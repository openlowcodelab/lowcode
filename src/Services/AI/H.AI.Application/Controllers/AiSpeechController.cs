using Microsoft.AspNetCore.Mvc;
using Volo.Abp;

namespace H.AI.Application.Controllers;

/// <summary>
/// 语音合成取音频（GET /api/ai/speech?text=要朗读的文本）。
/// 音频由服务端转发而不是直接把百炼的地址给浏览器：那条临时链是 http 的，
/// https 页面里放会被混合内容拦下，而且 24 小时就过期。
/// </summary>
[Route("api/ai")]
public class AiSpeechController : Controller
{
    private readonly AiSpeechService _speech;

    public AiSpeechController(AiSpeechService speech)
    {
        _speech = speech;
    }

    /// <summary>
    /// 朗读文本，返回 wav。voice 留空用配置的默认音色，language 留空按文本自动判定中英文。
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

        return new FileContentResult(audio, "audio/wav") { EnableRangeProcessing = true };
    }
}
