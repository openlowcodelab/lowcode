using H.Abp.Application.Contracts;

namespace H.MiniGame.Application.Contracts;

/// <summary>一局结束后上报成绩（写入游玩记录表）</summary>
public class RecordGamePlayDto
{
    /// <summary>游戏编码，对应客户端 GameCatalog 里的 Code</summary>
    public string GameCode { get; set; } = string.Empty;

    public string GameName { get; set; } = string.Empty;

    public int Score { get; set; }

    /// <summary>归一化 0–1000 综合分，排行榜按它聚合</summary>
    public int NormalizedScore { get; set; }

    /// <summary>留空时使用当前登录用户，仍为空则记为「匿名玩家」</summary>
    public string? PlayerName { get; set; }

    /// <summary>win / lose / draw / complete</summary>
    public string? Result { get; set; }

    /// <summary>简单 / 中等 / 挑战</summary>
    public string? Difficulty { get; set; }

    public string? Detail { get; set; }

    public int DurationSeconds { get; set; }
}

/// <summary>一条游玩记录</summary>
public class PlayRecordDto
{
    public Guid Id { get; set; }
    public string GameCode { get; set; } = string.Empty;
    public string GameName { get; set; } = string.Empty;
    public string PlayerName { get; set; } = string.Empty;
    public int Score { get; set; }
    public int NormalizedScore { get; set; }
    public string Result { get; set; } = GameResults.Complete;
    public string ResultName { get; set; } = "完成";
    public string Difficulty { get; set; } = GameDifficulty.Normal;
    public int DurationSeconds { get; set; }
    public string? Detail { get; set; }
    public DateTime CreationTime { get; set; }
}

/// <summary>游玩记录查询参数</summary>
public class PlayRecordQueryDto : PagedResultRequestDto
{
    public string? GameCode { get; set; }
    public string? PlayerName { get; set; }
    public string? Result { get; set; }

    /// <summary>简单 / 中等 / 挑战，留空为全部</summary>
    public string? Difficulty { get; set; }

    public string? Filter { get; set; }
}

/// <summary>排行榜查询参数</summary>
public class LeaderboardQueryDto
{
    public string? GameCode { get; set; }

    /// <summary>难度分维：留空为全部难度混合，指定则只统计该难度成绩</summary>
    public string? Difficulty { get; set; }

    /// <summary>0 表示全部时间，7 / 30 表示近 N 天</summary>
    public int Days { get; set; }

    public int Top { get; set; } = 20;
}

/// <summary>排行榜一行（按玩家聚合，分数均为归一化 0–1000 综合分）</summary>
public class LeaderboardItemDto
{
    public int Rank { get; set; }
    public string PlayerName { get; set; } = string.Empty;
    public int Games { get; set; }
    public int Wins { get; set; }

    /// <summary>最佳综合分（0–1000）</summary>
    public int BestScore { get; set; }

    /// <summary>综合分累计</summary>
    public long TotalScore { get; set; }

    /// <summary>综合分场均</summary>
    public int AvgScore { get; set; }
    public DateTime LastPlayedAt { get; set; }
}

/// <summary>按游戏聚合的游玩统计（大厅卡片 / 游玩页头部）</summary>
public class GameStatsDto
{
    public string GameCode { get; set; } = string.Empty;
    public int PlayCount { get; set; }
    public int BestScore { get; set; }

    /// <summary>该游戏的最佳归一化综合分，用于大厅关卡 / 星级进度</summary>
    public int NormalizedBest { get; set; }
}