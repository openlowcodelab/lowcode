namespace H.AI.Application;

/// <summary>
/// 语音合成配置（配置节 AI:Speech，每项都有默认值，不配也能直接用）
/// </summary>
public class AiSpeechOptions
{
    public const string SectionName = "AI:Speech";

    /// <summary>百炼非实时语音合成模型</summary>
    public string Model { get; set; } = "qwen3-tts-flash";

    /// <summary>系统音色，Ethan 是标准美式英文男声，课内听力读起来接近教材录音</summary>
    public string Voice { get; set; } = "Ethan";

    /// <summary>音频缓存目录，为空时用 {ContentRoot}/App_Data/ai-speech</summary>
    public string? CachePath { get; set; }

    /// <summary>远端合成超时（秒）</summary>
    public int TimeoutSeconds { get; set; } = 30;
}
