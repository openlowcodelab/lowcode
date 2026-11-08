using Volo.Abp.Domain.Entities.Auditing;
using Volo.Abp.MultiTenancy;

namespace H.MiniGame.EntityFrameworkCore;

/// <summary>
/// 一局游戏的游玩记录。游戏名称 / 编码 / 渲染器为当时的快照，
/// 即使游戏条目后来被改名或删除，历史记录与排行榜依然可读。
/// </summary>
public class GamePlayRecord : CreationAuditedEntity<Guid>, IMultiTenant
{
    public virtual Guid? TenantId { get; set; }

    public Guid GameId { get; set; }

    public string GameCode { get; set; } = string.Empty;

    public string GameName { get; set; } = string.Empty;

    public string Renderer { get; set; } = string.Empty;

    public string PlayerName { get; set; } = string.Empty;

    public int Score { get; set; }

    /// <summary>win / lose / draw / complete</summary>
    public string Result { get; set; } = "complete";

    /// <summary>本局用时（秒）</summary>
    public int DurationSeconds { get; set; }

    /// <summary>结算补充说明，如「消除 3 行」</summary>
    public string? Detail { get; set; }

    /// <summary>本局生效的玩法参数快照（JSON）</summary>
    public string? ConfigJson { get; set; }
}
