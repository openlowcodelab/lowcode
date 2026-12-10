namespace H.Education.Application.Speech;

/// <summary>
/// 朗读语音合成配置（配置节 Education:Speech，每项都有默认值，不配也能直接用）
/// </summary>
public class SpeechOptions
{
    public const string SectionName = "Education:Speech";

    /// <summary>英文音色，AriaNeural 是标准美式女声，课内听力读起来接近教材录音</summary>
    public string EnglishVoice { get; set; } = "en-US-AriaNeural";

    /// <summary>中文音色</summary>
    public string ChineseVoice { get; set; } = "zh-CN-XiaoxiaoNeural";

    /// <summary>音频缓存目录，为空时用 {ContentRoot}/App_Data/speech</summary>
    public string? CachePath { get; set; }

    /// <summary>单次合成超时（秒）</summary>
    public int TimeoutSeconds { get; set; } = 20;
}
