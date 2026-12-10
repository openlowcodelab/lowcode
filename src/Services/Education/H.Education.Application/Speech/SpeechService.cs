using System.Buffers.Binary;
using System.Collections.Concurrent;
using System.Globalization;
using System.Net.WebSockets;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Options;
using Volo.Abp;

namespace H.Education.Application.Speech;

/// <summary>
/// Edge 在线朗读语音合成：走微软 Edge 浏览器「大声朗读」用的那套神经音色，返回 mp3。
/// 选它是因为不要密钥、不要付费，发音又比系统 SAPI 音色标准得多（本机浏览器只有中文桌面音色）。
/// 代价是这并非微软对外的正式 API：鉴权、端点、音色列表都可能被单方面改掉，
/// 整批请求返回 403 就说明接口变了，需要照着 Edge 当时的实际请求重新对齐（算法见 EdgeSecMsGec）。
/// 合成结果按「音色 + 文本」落盘缓存，同一句重复播放不再请求远端，也顺带避开按 IP 的限速。
/// </summary>
public class SpeechService
{
    /// <summary>单次合成的字符上限：太长的一句话会让播放器等太久，也接近 SSML 的安全长度</summary>
    private const int MaxTextLength = 600;

    private const string Host = "speech.platform.bing.com";
    private const string SynthesizePath = "/consumer/speech/synthesize/readaloud/edge/v1";
    private const string VoiceListPath = "/consumer/speech/synthesize/readaloud/voices/list";
    private const string ChromiumMajor = "143";
    private const string UserAgent =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) " +
        $"Chrome/{ChromiumMajor}.0.0.0 Safari/537.36 Edg/{ChromiumMajor}.0.0.0";

    /// <summary>Edge 扩展调这个接口时带的来源标识，缺了会被当成非浏览器流量</summary>
    private const string ExtensionOrigin = "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold";

    private const string SsmlVoicePrefix = "Microsoft Server Speech Text to Speech Voice";

    /// <summary>本地时钟与微软服务器时间的偏差（秒），令牌只认 5 分钟窗口，漂多了直接 403</summary>
    private static double clockSkewSeconds;

    /// <summary>正在合成中的句子，避免同一句并发打远端（服务是 Transient，只能走静态）</summary>
    private static readonly ConcurrentDictionary<string, Task<byte[]>> InFlight = new();

    /// <summary>只为读响应头的 Date 校准时钟，长生命周期复用一个实例即可</summary>
    private static readonly HttpClient ProbeClient = new() { Timeout = TimeSpan.FromSeconds(5) };

    private readonly IHostEnvironment _environment;
    private readonly SpeechOptions _options;

    public SpeechService(IHostEnvironment environment, IOptions<SpeechOptions> options)
    {
        _environment = environment;
        _options = options.Value;
    }

    /// <summary>
    /// 取文本的朗读音频。voice 留空时按语种挑配置的默认音色（含汉字走中文音色），
    /// 显式指定语种比让服务端自己猜要准，单词级的短文本尤其容易猜错。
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

        var shortVoice = string.IsNullOrWhiteSpace(voice) ? PickVoice(text, languageType) : voice.Trim();
        var cacheFile = GetCachePath(text, shortVoice);

        if (File.Exists(cacheFile))
        {
            try
            {
                return await File.ReadAllBytesAsync(cacheFile, ct);
            }
            catch (IOException)
            {
                // 正好赶上别的进程在替换缓存，重新合成一次即可
            }
        }

        // 同一句并发只合成一次：免费的接口按 IP 限速，重复请求只会大家一起变慢
        var gate = new TaskCompletionSource<byte[]>(TaskCreationOptions.RunContinuationsAsynchronously);
        var running = InFlight.GetOrAdd(cacheFile, gate.Task);
        if (ReferenceEquals(running, gate.Task))
        {
            // 起个独立任务跑，发起方中途取消不该把同一句的其他等待者一起带崩
            _ = ProduceAsync(cacheFile, text, shortVoice, gate);
        }

        return await running.WaitAsync(ct);
    }

    private async Task ProduceAsync(string cacheFile, string text, string shortVoice, TaskCompletionSource<byte[]> gate)
    {
        try
        {
            var audio = await SynthesizeAsync(text, shortVoice);
            await WriteCacheAsync(cacheFile, audio);
            gate.SetResult(audio);
        }
        catch (Exception ex)
        {
            gate.SetException(ex);
        }
        finally
        {
            InFlight.TryRemove(cacheFile, out _);
        }
    }

    private async Task<byte[]> SynthesizeAsync(string text, string shortVoice)
    {
        var timeout = TimeSpan.FromSeconds(_options.TimeoutSeconds > 0 ? _options.TimeoutSeconds : 20);
        var ssmlVoice = ToSsmlVoice(shortVoice);
        var locale = ToLocale(shortVoice);

        try
        {
            return await SynthesizeCoreAsync(text, ssmlVoice, locale, timeout);
        }
        catch (EdgeRejectedException)
        {
            // 403 最常见的原因不是被封，而是本机时间跟微软差了 5 分钟以上，令牌按本地时间算就成了过期票
            if (await CorrectClockSkewAsync())
            {
                try
                {
                    return await SynthesizeCoreAsync(text, ssmlVoice, locale, timeout);
                }
                catch (EdgeRejectedException)
                {
                    throw Rejected();
                }
            }

            throw Rejected();

            static UserFriendlyException Rejected() => new(
                "Edge 语音合成被拒绝（403）：微软改了这个免费接口的鉴权或端点，需要按 Edge 当前的实际请求重新适配");
        }
    }

    private static async Task<byte[]> SynthesizeCoreAsync(string text, string ssmlVoice, string locale, TimeSpan timeout)
    {
        using var ws = new ClientWebSocket();
        ws.Options.SetRequestHeader("User-Agent", UserAgent);
        ws.Options.SetRequestHeader("Accept-Language", "en-US,en;q=0.9");
        ws.Options.SetRequestHeader("Pragma", "no-cache");
        ws.Options.SetRequestHeader("Cache-Control", "no-cache");
        ws.Options.SetRequestHeader("Origin", ExtensionOrigin);
        ws.Options.SetRequestHeader("Cookie", $"muid={RandomHex(16)};");

        var url = $"wss://{Host}{SynthesizePath}?TrustedClientToken={EdgeSecMsGec.TrustedClientToken}" +
                  $"&ConnectionId={Guid.NewGuid():N}" +
                  $"&Sec-MS-GEC={EdgeSecMsGec.Generate(UnixNow() + clockSkewSeconds)}" +
                  $"&Sec-MS-GEC-Version={EdgeSecMsGec.SecMsGecVersion}";

        using var cts = new CancellationTokenSource(timeout);
        try
        {
            await ws.ConnectAsync(new Uri(url), cts.Token);
        }
        catch (WebSocketException ex) when (ex.Message.Contains("403", StringComparison.Ordinal))
        {
            throw new EdgeRejectedException();
        }
        catch (OperationCanceledException)
        {
            throw new UserFriendlyException($"连接 Edge 语音服务超时（{timeout.TotalSeconds:0} 秒）");
        }
        catch (WebSocketException ex)
        {
            throw new UserFriendlyException($"无法连接 Edge 语音服务：{ex.Message}");
        }

        await SendAsync(ws, BuildConfigMessage(), cts.Token);
        await SendAsync(ws, BuildSsmlMessage(text, ssmlVoice, locale), cts.Token);

        var audio = await ReceiveAsync(ws, cts.Token);

        // 收完主动收尾，别留着一条半开连接；失败无所谓，using 会兜底
        try
        {
            using var closeCts = new CancellationTokenSource(1000);
            await ws.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, "completed", closeCts.Token);
        }
        catch (Exception ex) when (ex is WebSocketException or OperationCanceledException or ObjectDisposedException)
        {
        }

        return audio;
    }

    private static async Task SendAsync(ClientWebSocket ws, string message, CancellationToken ct)
    {
        var payload = Encoding.UTF8.GetBytes(message);
        await ws.SendAsync(payload, WebSocketMessageType.Text, true, ct);
    }

    /// <summary>
    /// 一条 speech.config + 一条 ssml，之后按二进制块收 mp3，直到 Path:turn.end。
    /// 文本块里的 Path:response 带 error 时是服务端在报参数错，原样抛出去才好定位。
    /// </summary>
    private static async Task<byte[]> ReceiveAsync(ClientWebSocket ws, CancellationToken ct)
    {
        var buffer = new byte[16 * 1024];
        using var message = new MemoryStream();
        var audio = new MemoryStream();

        try
        {
            while (true)
            {
                message.SetLength(0);
                WebSocketReceiveResult result;
                do
                {
                    result = await ws.ReceiveAsync(buffer, ct);
                    if (result.MessageType == WebSocketMessageType.Close)
                    {
                        throw new UserFriendlyException("Edge 语音服务提前关闭了连接，音频不完整");
                    }

                    message.Write(buffer, 0, result.Count);
                } while (!result.EndOfMessage);

                if (result.MessageType == WebSocketMessageType.Binary)
                {
                    AppendAudio(message, audio);
                    continue;
                }

                var path = ReadTextPath(message);
                if (path == "turn.end")
                {
                    if (audio.Length == 0)
                    {
                        throw new UserFriendlyException("Edge 语音合成没有返回音频");
                    }

                    return audio.ToArray();
                }

                if (path == "response")
                {
                    var body = Encoding.UTF8.GetString(message.GetBuffer(), 0, (int)message.Length);
                    if (body.Contains("\"error\"", StringComparison.Ordinal))
                    {
                        throw new UserFriendlyException($"Edge 语音合成失败：{Truncate(body, 300)}");
                    }
                }
            }
        }
        catch (OperationCanceledException)
        {
            throw new UserFriendlyException("Edge 语音合成超时，没有收到完整的音频");
        }
        finally
        {
            audio.Dispose();
        }
    }

    /// <summary>二进制块前两字节是头部长度，头部之后紧跟 \r\n 才是音频负载</summary>
    private static void AppendAudio(MemoryStream message, MemoryStream audio)
    {
        var data = message.GetBuffer();
        var length = (int)message.Length;
        if (length < 2)
        {
            throw new UserFriendlyException("Edge 语音返回的音频块缺少头部长度");
        }

        var headerLength = BinaryPrimitives.ReadUInt16BigEndian(data.AsSpan(0, 2));
        if (headerLength > length)
        {
            throw new UserFriendlyException("Edge 语音返回的音频块头部长度超出包体");
        }

        var header = Encoding.UTF8.GetString(data, 0, headerLength);
        if (!header.Contains("Path:audio", StringComparison.Ordinal))
        {
            throw new UserFriendlyException($"Edge 语音返回了非音频数据块：{Truncate(header, 200)}");
        }

        var payloadStart = Math.Min(headerLength + 2, length);
        audio.Write(data, payloadStart, length - payloadStart);
    }

    private static string? ReadTextPath(MemoryStream message)
    {
        var text = Encoding.UTF8.GetString(message.GetBuffer(), 0, (int)message.Length);
        var split = text.IndexOf("\r\n\r\n", StringComparison.Ordinal);
        var header = split < 0 ? text : text[..split];

        foreach (var line in header.Split(["\r\n"], StringSplitOptions.RemoveEmptyEntries))
        {
            var index = line.IndexOf(':');
            if (index > 0 && line[..index] == "Path")
            {
                return line[(index + 1)..];
            }
        }

        return null;
    }

    /// <summary>要 48kbps 的 CBR mp3：浏览器原生能播，体积也只有 wav 的几分之一</summary>
    private const string ConfigPayload =
        """{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"true","wordBoundaryEnabled":"false"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}""";

    private static string BuildConfigMessage() =>
        $"X-Timestamp:{JavaScriptDate()}\r\n" +
        "Content-Type:application/json; charset=utf-8\r\n" +
        "Path:speech.config\r\n\r\n" +
        $"{ConfigPayload}\r\n";

    private static string BuildSsmlMessage(string text, string ssmlVoice, string locale) =>
        $"X-RequestId:{Guid.NewGuid():N}\r\n" +
        "Content-Type:application/ssml+xml\r\n" +
        $"X-Timestamp:{JavaScriptDate()}Z\r\n" +
        "Path:ssml\r\n\r\n" +
        $"<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='{locale}'>" +
        $"<voice name='{ssmlVoice}'>" +
        $"<prosody pitch='+0Hz' rate='+0%' volume='+0%'>{EscapeXml(text)}</prosody>" +
        "</voice></speak>";

    /// <summary>微软要的是完整音色名，形如 Microsoft Server Speech Text to Speech Voice (en-US, AriaNeural)</summary>
    private static string ToSsmlVoice(string voice)
    {
        if (voice.StartsWith(SsmlVoicePrefix, StringComparison.OrdinalIgnoreCase))
        {
            return voice;
        }

        var parts = voice.Split('-', 3);
        if (parts.Length < 3 || !parts[2].EndsWith("Neural", StringComparison.OrdinalIgnoreCase))
        {
            return voice;
        }

        var name = parts[2];
        var region = parts[1];

        // zh-CN-liaoning-XiaobeiNeural 这种带方言名的，方言部分要并到区域里
        var dash = name.IndexOf('-');
        if (dash > 0)
        {
            region = $"{region}-{name[..dash]}";
            name = name[(dash + 1)..];
        }

        return $"{SsmlVoicePrefix} ({parts[0]}-{region}, {name})";
    }

    private static string ToLocale(string voice)
    {
        var parts = voice.Split('-');
        return parts.Length >= 2 ? $"{parts[0]}-{parts[1]}" : "en-US";
    }

    private string PickVoice(string text, string? languageType)
    {
        var language = (languageType ?? string.Empty).Trim();
        if (language.Length > 0)
        {
            return language.StartsWith("zh", StringComparison.OrdinalIgnoreCase)
                   || language.Equals("Chinese", StringComparison.OrdinalIgnoreCase)
                ? _options.ChineseVoice
                : _options.EnglishVoice;
        }

        return ContainsHan(text) ? _options.ChineseVoice : _options.EnglishVoice;
    }

    private static bool ContainsHan(string text) =>
        text.Any(c => c >= 0x4E00 && c <= 0x9FFF);

    /// <summary>缓存文件名只由音色和文本决定，同一句反复播放（含慢速重播）不再打远端</summary>
    private string GetCachePath(string text, string voice)
    {
        var hash = Convert.ToHexString(
            SHA256.HashData(Encoding.UTF8.GetBytes($"edge|{voice}|{text}"))
        ).ToLowerInvariant();
        var root = string.IsNullOrWhiteSpace(_options.CachePath)
            ? Path.Combine(_environment.ContentRootPath, "App_Data", "speech")
            : _options.CachePath;

        return Path.Combine(root, $"{hash[..40]}.mp3");
    }

    private static async Task WriteCacheAsync(string cacheFile, byte[] audio)
    {
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(cacheFile)!);

            // 临时名带随机后缀：两个并发请求写同一个 .tmp 会互相踩，改名时还会抛文件占用
            var tempFile = $"{cacheFile}.{Guid.NewGuid():N}.tmp";
            await File.WriteAllBytesAsync(tempFile, audio);
            File.Move(tempFile, cacheFile, true);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            // 缓存没落成不影响这次播放，下次重新合成
        }
    }

    /// <summary>
    /// 用音色列表接口的响应头 Date 校准本地时钟偏差。
    /// 拿不到服务器时间、或偏差本来就很小，都说明 403 不是时钟问题，返回 false 让上层按接口变更处理。
    /// </summary>
    private async Task<bool> CorrectClockSkewAsync()
    {
        try
        {
            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(5));
            using var request = new HttpRequestMessage(
                HttpMethod.Get,
                $"https://{Host}{VoiceListPath}?trustedclienttoken={EdgeSecMsGec.TrustedClientToken}");
            request.Headers.TryAddWithoutValidation("User-Agent", UserAgent);

            using var response = await ProbeClient.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cts.Token);
            if (response.Headers.Date is not { } serverDate)
            {
                return false;
            }

            var skew = (serverDate.UtcDateTime - DateTime.UtcNow).TotalSeconds;
            if (Math.Abs(skew - clockSkewSeconds) < 1)
            {
                return false;
            }

            clockSkewSeconds = skew;
            return true;
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or OperationCanceledException)
        {
            return false;
        }
    }

    private static double UnixNow() =>
        (DateTime.UtcNow - DateTime.UnixEpoch).TotalSeconds;

    /// <summary>微软的日期头是 JavaScript Date 的字符串形式，写法不能随手改</summary>
    private static string JavaScriptDate() =>
        DateTime.UtcNow.ToString("ddd MMM dd yyyy HH:mm:ss", CultureInfo.InvariantCulture) +
        " GMT+0000 (Coordinated Universal Time)";

    private static string RandomHex(int bytes)
    {
        var buffer = new byte[bytes];
        RandomNumberGenerator.Fill(buffer);
        return Convert.ToHexString(buffer);
    }

    /// <summary>SSML 是 XML，先转义再顺手丢掉 XML 不接受的控制字符</summary>
    private static string EscapeXml(string text)
    {
        var builder = new StringBuilder(text.Length + 16);
        foreach (var c in text)
        {
            switch (c)
            {
                case '&':
                    builder.Append("&amp;");
                    break;
                case '<':
                    builder.Append("&lt;");
                    break;
                case '>':
                    builder.Append("&gt;");
                    break;
                case '"':
                    builder.Append("&quot;");
                    break;
                case '\'':
                    builder.Append("&apos;");
                    break;
                default:
                    // \n \r \t 与 0x20 以上才合法（0x7F 一并丢掉）
                    if (c is '\n' or '\r' or '\t' || (c >= 0x20 && c != 0x7F))
                    {
                        builder.Append(c);
                    }

                    break;
            }
        }

        return builder.ToString();
    }

    private static string Truncate(string text, int max) =>
        text.Length <= max ? text : text[..max] + "…";

    /// <summary>内部信号：握手被微软按 403 拒了，先当时钟问题重试一次</summary>
    private sealed class EdgeRejectedException : Exception;
}
