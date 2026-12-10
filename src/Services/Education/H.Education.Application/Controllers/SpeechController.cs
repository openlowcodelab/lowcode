using H.Education.Application.Speech;
using Microsoft.AspNetCore.Mvc;
using Volo.Abp;

namespace H.Education.Application.Controllers;

/// <summary>
/// 朗读语音合成（GET /api/education/speech?text=要朗读的文本）。
/// 合成由服务端代跑 Edge 在线朗读，而不是让浏览器直连：一是浏览器侧没有可用的英文神经音色，
/// 二是音频要按文本落盘缓存，同一句不该反复打远端（那边按 IP 限速）。
/// </summary>
[Route("api/education")]
public class SpeechController : Controller
{
    private readonly SpeechService _speech;

    public SpeechController(SpeechService speech)
    {
        _speech = speech;
    }

    /// <summary>
    /// 朗读文本，返回 mp3。voice 留空按文本语种挑配置的默认音色，language 留空按有没有汉字判定中英文。
    /// 音频内容只由文本与音色决定，同一句在浏览器里也缓存一小时，重复播放不再走服务端。
    /// </summary>
    [HttpGet("speech")]
    [ResponseCache(Duration = 3600, Location = ResponseCacheLocation.Any)]
    public async Task<IActionResult> GetAsync(string? text, string? voice, string? language, CancellationToken ct)
    {
        byte[] audio;
        try
        {
            audio = await _speech.GetAudioAsync(text, voice, language, ct);
        }
        catch (UserFriendlyException ex)
        {
            // 只回状态码和一句话：浏览器媒体请求失败后页面会自己退回本地合成
            return BadRequest(ex.Message);
        }

        return new FileContentResult(audio, "audio/mpeg") { EnableRangeProcessing = true };
    }
}
