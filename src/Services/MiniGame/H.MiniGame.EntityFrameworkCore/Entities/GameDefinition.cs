using Volo.Abp.Domain.Entities.Auditing;
using Volo.Abp.MultiTenancy;

namespace H.MiniGame.EntityFrameworkCore;

/// <summary>
/// 小游戏目录条目：一条记录就是一个可在大厅点开游玩的游戏。
/// 展示信息存在库里可人工覆盖，玩法与参数定义来自低代码元数据（GameSchema）。
/// </summary>
public class GameDefinition : AuditedEntity<Guid>, IMultiTenant
{
    public virtual Guid? TenantId { get; set; }

    /// <summary>唯一编码（内置玩法用元数据里的 code）</summary>
    public string Code { get; set; } = string.Empty;

    public string Name { get; set; } = string.Empty;

    public string Icon { get; set; } = "🎮";

    public string Category { get; set; } = "休闲";

    /// <summary>渲染器标识，对应元数据里的 renderer</summary>
    public string Renderer { get; set; } = string.Empty;

    /// <summary>本条目的玩法参数覆盖值（JSON 字典）；为空时全部取元数据默认值</summary>
    public string? ConfigJson { get; set; }

    public string? Description { get; set; }

    public string Difficulty { get; set; } = "简单";

    public int SortOrder { get; set; }

    public bool IsEnabled { get; set; } = true;

    /// <summary>累计游玩次数</summary>
    public int PlayCount { get; set; }

    /// <summary>历史最高分</summary>
    public int BestScore { get; set; }
}
