namespace H.MiniGame.Application.Contracts;

/// <summary>
/// 魂斗罗的跨局进度：续玩所在幕、已解锁武器与各幕最佳成绩。
/// 幕目录、武器与 boss 数值都在客户端，服务端只记账。
/// </summary>
public class ContraProfileDto
{
    public string PlayerName { get; set; } = string.Empty;

    /// <summary>已打通的幕数，客户端据此决定从哪一幕续、解锁到哪一幕</summary>
    public int ClearedCount { get; set; }

    /// <summary>最后一局所在的幕编码</summary>
    public string CurrentStageCode { get; set; } = "jungle";

    /// <summary>逗号分隔的已解锁武器编码</summary>
    public string UnlockedWeapons { get; set; } = "rifle";

    public int BestScore { get; set; }

    public int TotalRuns { get; set; }

    public List<ContraStageProgressDto> Stages { get; set; } = [];
}

/// <summary>一幕的存档摘要</summary>
public class ContraStageProgressDto
{
    public string StageCode { get; set; } = string.Empty;

    public bool Cleared { get; set; }

    public int BestScore { get; set; }

    /// <summary>打通该局的最短用时（秒）</summary>
    public int BestTimeSeconds { get; set; }

    public int BestKills { get; set; }

    public int Runs { get; set; }
}

/// <summary>一局魂斗罗结束时上报的进度增量（成绩本身走 RecordPlayAsync）</summary>
public class SaveContraRunDto
{
    public string? PlayerName { get; set; }

    /// <summary>本局所在幕编码</summary>
    public string StageCode { get; set; } = string.Empty;

    /// <summary>本局得分</summary>
    public int Score { get; set; }

    /// <summary>本局用时（秒）</summary>
    public int DurationSeconds { get; set; }

    /// <summary>是否打通这一幕</summary>
    public bool Cleared { get; set; }

    /// <summary>本局击毁数，只用于刷新单幕最佳</summary>
    public int Kills { get; set; }

    /// <summary>本局掉命数，仅作客户端展示，服务端不记账</summary>
    public int LivesLost { get; set; }

    /// <summary>本局结束时持有的武器，用来累积「摸过哪些枪」</summary>
    public string? WeaponCode { get; set; }
}
