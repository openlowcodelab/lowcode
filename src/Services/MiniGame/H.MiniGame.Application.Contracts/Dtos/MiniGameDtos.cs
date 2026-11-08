using H.Abp.Application.Contracts;

namespace H.MiniGame.Application.Contracts;

/// <summary>游戏条目</summary>
public class GameDto : AuditedEntityDto<Guid>
{
    /// <summary>唯一编码（种子数据用，新增时可留空由服务端生成）</summary>
    public string Code { get; set; } = string.Empty;

    public string Name { get; set; } = string.Empty;

    public string Icon { get; set; } = "🎮";

    public string Category { get; set; } = "休闲";

    /// <summary>渲染器标识，对应元数据 game-schemas.json 中的 renderer</summary>
    public string Renderer { get; set; } = string.Empty;

    /// <summary>渲染器显示名（服务端按元数据解析）</summary>
    public string RendererName { get; set; } = string.Empty;

    /// <summary>玩法说明（服务端按元数据解析）</summary>
    public string? HowToPlay { get; set; }

    /// <summary>本条目的参数覆盖值（JSON 字典），与元数据默认值合并后传给游戏组件</summary>
    public string? ConfigJson { get; set; }

    public string? Description { get; set; }

    public string Difficulty { get; set; } = "简单";

    public int SortOrder { get; set; }

    public bool IsEnabled { get; set; } = true;

    public int PlayCount { get; set; }

    public int BestScore { get; set; }
}

/// <summary>新增 / 编辑游戏条目</summary>
public class CreateUpdateGameDto
{
    public string? Code { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Icon { get; set; } = "🎮";
    public string Category { get; set; } = "休闲";

    /// <summary>渲染器标识（必须来自玩法元数据）</summary>
    public string Renderer { get; set; } = string.Empty;

    public string? Description { get; set; }
    public string Difficulty { get; set; } = "简单";
    public int SortOrder { get; set; } = 100;
    public bool IsEnabled { get; set; } = true;

    /// <summary>玩法参数覆盖值，JSON 字典字符串</summary>
    public string? ConfigJson { get; set; }
}

/// <summary>游戏列表查询参数</summary>
public class GameQueryDto : PagedResultRequestDto
{
    public string? Filter { get; set; }
    public string? Category { get; set; }
    public string? Renderer { get; set; }
    public bool? IsEnabled { get; set; }
}

/// <summary>一局结束后上报成绩（同时写入游玩记录表）</summary>
public class RecordGamePlayDto
{
    public Guid GameId { get; set; }

    public int Score { get; set; }

    /// <summary>留空时使用当前登录用户，仍为空则记为「匿名玩家」</summary>
    public string? PlayerName { get; set; }

    /// <summary>win / lose / draw / complete</summary>
    public string? Result { get; set; }

    public string? Detail { get; set; }

    public int DurationSeconds { get; set; }
}

/// <summary>玩法元数据集合（管理页动态表单与元数据面板的数据源）</summary>
public class GameSchemaSetDto
{
    public GameSchema[] Schemas { get; set; } = [];

    /// <summary>embedded（内嵌资源）或 file（部署目录热覆盖）</summary>
    public string Source { get; set; } = "embedded";

    public string? SourcePath { get; set; }
}

/// <summary>从元数据同步内置玩法</summary>
public class SyncSchemasDto
{
    /// <summary>是否用元数据覆盖已存在条目的展示信息（不会覆盖玩法参数、启停与排序）</summary>
    public bool RefreshExisting { get; set; }

    /// <summary>只同步指定编码，留空则同步全部</summary>
    public string[]? Codes { get; set; }
}

public class SyncSchemasResultDto
{
    public int Created { get; set; }
    public int Updated { get; set; }
    public int SchemaCount { get; set; }
    public string Source { get; set; } = "embedded";
}

/// <summary>一条游玩记录</summary>
public class PlayRecordDto
{
    public Guid Id { get; set; }
    public Guid GameId { get; set; }
    public string GameCode { get; set; } = string.Empty;
    public string GameName { get; set; } = string.Empty;
    public string Renderer { get; set; } = string.Empty;
    public string RendererName { get; set; } = string.Empty;
    public string PlayerName { get; set; } = string.Empty;
    public int Score { get; set; }
    public string Result { get; set; } = GameResults.Complete;
    public string ResultName { get; set; } = "完成";
    public int DurationSeconds { get; set; }
    public string? Detail { get; set; }
    public DateTime CreationTime { get; set; }
}

/// <summary>游玩记录查询参数</summary>
public class PlayRecordQueryDto : PagedResultRequestDto
{
    public Guid? GameId { get; set; }
    public string? PlayerName { get; set; }
    public string? Renderer { get; set; }
    public string? Result { get; set; }
    public string? Filter { get; set; }
}

/// <summary>排行榜查询参数</summary>
public class LeaderboardQueryDto
{
    public Guid? GameId { get; set; }

    /// <summary>0 表示全部时间，7 / 30 表示近 N 天</summary>
    public int Days { get; set; }

    public int Top { get; set; } = 20;
}

/// <summary>排行榜一行（按玩家聚合）</summary>
public class LeaderboardItemDto
{
    public int Rank { get; set; }
    public string PlayerName { get; set; } = string.Empty;
    public int Games { get; set; }
    public int Wins { get; set; }
    public int BestScore { get; set; }
    public long TotalScore { get; set; }
    public int AvgScore { get; set; }
    public DateTime LastPlayedAt { get; set; }
}
