using System.Buffers.Binary;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using H.AI.Application.Contracts;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Options;
using Volo.Abp;

namespace H.AI.Application;

/// <summary>
/// 阿里云百炼 Qwen-TTS 语音合成：把文本合成成人声 wav。
/// 远端只给 24 小时有效的临时下载链，所以按文本内容把音频落盘缓存，
/// 同一句反复播放（含慢速重播）不再请求远端、也不再产生费用。
/// </summary>
public class AiSpeechService
{
    // 百炼非实时语音合成的单次文本上限
    private const int MaxTextLength = 600;

    private readonly ILLMAppService _llmAppService;
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IHostEnvironment _environment;
    private readonly AiSpeechOptions _options;

    public AiSpeechService(
        ILLMAppService llmAppService,
        IHttpClientFactory httpClientFactory,
        IHostEnvironment environment,
        IOptions<AiSpeechOptions> options)
    {
        _llmAppService = llmAppService;
        _httpClientFactory = httpClientFactory;
        _environment = environment;
        _options = options.Value;
    }

    /// <summary>
    /// 取文本的朗读音频。languageType 留空时按文本里有没有汉字判定中/英文，
    /// 显式指定语种比让模型自己猜要准，单词级的短文本尤其容易猜错。
    /// </summary>
    public async Task<byte[]> GetAudioAsync(string? text, string? voice, string? languageType, CancellationToken ct = default)
    {
        text = (text ?? string.Empty).Trim();
        if (text.Length == 0)
        {
            throw new UserFriendlyException("要合成的文本为空");
        }

        if (text.Length > MaxTextLength)
        {
            throw new UserFriendlyException($"语音合成单次最多 {MaxTextLength} 字，当前 {text.Length} 字");
        }

        var usedVoice = string.IsNullOrWhiteSpace(voice) ? _options.Voice : voice.Trim();
        var usedLanguage = string.IsNullOrWhiteSpace(languageType) ? DetectLanguage(text) : languageType.Trim();
        var cacheFile = GetCachePath(text, usedVoice, usedLanguage);

        if (File.Exists(cacheFile))
        {
            return await File.ReadAllBytesAsync(cacheFile, ct);
        }

        var audio = await SynthesizeAsync(text, usedVoice, usedLanguage, ct);
        FixWavSizes(audio);

        Directory.CreateDirectory(Path.GetDirectoryName(cacheFile)!);
        var tempFile = cacheFile + ".tmp";
        await File.WriteAllBytesAsync(tempFile, audio, ct);
        // 改名而不是直接写，避免并发播放读到半截音频
        File.Move(tempFile, cacheFile, true);

        return audio;
    }

    private async Task<byte[]> SynthesizeAsync(string text, string voice, string languageType, CancellationToken ct)
    {
        var credential = await ResolveCredentialAsync(ct)
            ?? throw new UserFriendlyException("没有可用的阿里云百炼模型配置，无法合成语音，请先在 AI 应用里配置并启用模型");

        var payload = JsonSerializer.Serialize(new
        {
            model = _options.Model,
            input = new { text, voice, language_type = languageType }
        });

        var client = _httpClientFactory.CreateClient(nameof(AiSpeechService));
        client.Timeout = TimeSpan.FromSeconds(_options.TimeoutSeconds > 0 ? _options.TimeoutSeconds : 30);

        using var request = new HttpRequestMessage(HttpMethod.Post, BuildEndpoint(credential.BaseUrl!));
        request.Headers.TryAddWithoutValidation("Authorization", $"Bearer {credential.ApiKey}");
        request.Content = new StringContent(payload, Encoding.UTF8, "application/json");

        byte[] audio;
        try
        {
            using var response = await client.SendAsync(request, ct);
            var body = await response.Content.ReadAsStringAsync(ct);
            if (!response.IsSuccessStatusCode)
            {
                throw new UserFriendlyException($"语音合成失败（HTTP {(int)response.StatusCode}）：{Truncate(body, 300)}");
            }

            var audioUrl = ReadAudioUrl(body)
                ?? throw new UserFriendlyException($"语音合成没有返回音频地址：{Truncate(body, 300)}");

            audio = await client.GetByteArrayAsync(audioUrl, ct);
        }
        catch (UserFriendlyException)
        {
            throw;
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException && !ct.IsCancellationRequested)
        {
            // 超时与网络故障也按友好错误返回，让页面立刻退回浏览器本地合成
            throw new UserFriendlyException($"语音合成请求失败：{ex.Message}");
        }

        return audio;
    }

    /// <summary>
    /// 取可用的百炼凭据：默认配置就是百炼时直接用，否则退到第一条启用的百炼配置。
    /// 密钥只能走凭据接口，列表接口输出的是掩码。
    /// </summary>
    private async Task<LLMDto?> ResolveCredentialAsync(CancellationToken ct)
    {
        var configured = (await _llmAppService.GetDefaultCredentialAsync(ct)).Data;
        if (IsUsable(configured))
        {
            return configured;
        }

        var configs = (await _llmAppService.GetAllAsync()).Data ?? [];
        foreach (var config in configs.Where(x => x.IsEnabled && IsDashScope(x)))
        {
            var credential = (await _llmAppService.GetCredentialAsync(config.Id)).Data;
            if (IsUsable(credential))
            {
                return credential;
            }
        }

        return null;
    }

    private static bool IsUsable(LLMDto? config) =>
        config is { IsEnabled: true } && !string.IsNullOrWhiteSpace(config.ApiKey) && IsDashScope(config);

    // 语音合成只有百炼（DashScope）的 Key 能调，DeepSeek 之类的纯对话配置不适用
    private static bool IsDashScope(LLMDto config) =>
        (config.BaseUrl ?? string.Empty).Contains("dashscope", StringComparison.OrdinalIgnoreCase);

    /// <summary>
    /// 模型配置里的 BaseUrl 是 OpenAI 兼容模式路径，语音合成用的是原生接口，只取它的站点。
    /// </summary>
    private static string BuildEndpoint(string baseUrl)
    {
        var origin = new Uri(baseUrl).GetLeftPart(UriPartial.Authority);
        return $"{origin}/api/v1/services/aigc/multimodal-generation/generation";
    }

    private static string? ReadAudioUrl(string json)
    {
        try
        {
            using var doc = JsonDocument.Parse(json);
            if (doc.RootElement.TryGetProperty("output", out var output)
                && output.TryGetProperty("audio", out var audio)
                && audio.TryGetProperty("url", out var url))
            {
                return string.IsNullOrWhiteSpace(url.GetString()) ? null : url.GetString();
            }
        }
        catch (JsonException)
        {
            // 非 JSON 响应交给上层按失败处理
        }

        return null;
    }

    private string GetCachePath(string text, string voice, string languageType)
    {
        var hash = Convert.ToHexString(
            SHA256.HashData(Encoding.UTF8.GetBytes($"{_options.Model}|{voice}|{languageType}|{text}"))
        ).ToLowerInvariant();
        var root = string.IsNullOrWhiteSpace(_options.CachePath)
            ? Path.Combine(_environment.ContentRootPath, "App_Data", "ai-speech")
            : _options.CachePath;

        return Path.Combine(root, $"{hash[..40]}.wav");
    }

    private static string DetectLanguage(string text) =>
        text.Any(c => c >= 0x4E00 && c <= 0x9FFF) ? "Chinese" : "English";

    private static string Truncate(string text, int max) =>
        text.Length <= max ? text : text[..max] + "…";

    /// <summary>
    /// 百炼是流式落盘的，RIFF 与 data 的长度字段填的是占位的 2GB。
    /// 播放端据此认为音频还没下载完，会一直卡在加载不报错，所以按真实字节数改写这两处。
    /// </summary>
    private static void FixWavSizes(byte[] wav)
    {
        if (wav.Length < 44
            || BitConverter.ToUInt32(wav, 0) != ToFourCc("RIFF")
            || BitConverter.ToUInt32(wav, 8) != ToFourCc("WAVE"))
        {
            return;
        }

        BinaryPrimitives.WriteUInt32LittleEndian(wav.AsSpan(4), (uint)(wav.Length - 8));

        for (var offset = 12; offset + 8 <= wav.Length;)
        {
            var size = BinaryPrimitives.ReadUInt32LittleEndian(wav.AsSpan(offset + 4));
            if (BitConverter.ToUInt32(wav, offset) == ToFourCc("data"))
            {
                BinaryPrimitives.WriteUInt32LittleEndian(wav.AsSpan(offset + 4), (uint)(wav.Length - offset - 8));
                return;
            }

            // wav 的块按偶数字节对齐，奇数长度要补一个填充字节
            offset += 8 + (int)size + (int)(size % 2);
        }
    }

    // 小端读出的四字符块标识，例如 "RIFF" -> 0x46464952
    private static uint ToFourCc(string tag) =>
        (uint)(tag[0] | (tag[1] << 8) | (tag[2] << 16) | (tag[3] << 24));
}
