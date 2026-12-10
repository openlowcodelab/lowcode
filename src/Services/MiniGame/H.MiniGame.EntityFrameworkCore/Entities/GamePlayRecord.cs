using Volo.Abp.Domain.Entities.Auditing;
using Volo.Abp.MultiTenancy;

namespace H.MiniGame.EntityFrameworkCore;

/// <summary>
/// 一局游戏的游玩记录。游戏编码 / 名称为当时的快照，
/// 游戏目录在客户端硬编码，历史记录与排行榜不依赖游戏条目表。
/// </summary>
public class GamePlayRecord : CreationAuditedEntity<Guid>, IMultiTenant
{
    public virtual Guid? TenantId { get; set; }

    public string GameCode { get; set; } = string.Empty;

    public string GameName { get; set; } = string.Empty;

    public string PlayerName { get; set; } = string.Empty;

    public int Score { get; set; }

    /// <summary>归一化 0–1000 综合分，跨游戏可比，排行榜按它聚合</summary>
    public int NormalizedScore { get; set; }

    /// <summary>win / lose / draw / complete</summary>
    public string Result { get; set; } = "complete";

    /// <summary>简单 / 中等 / 挑战</summary>
    public string Difficulty { get; set; } = "中等";

    /// <summary>本局用时（秒）</summary>
    public int DurationSeconds { get; set; }

    /// <summary>结算补充说明，如「消除 3 行」</summary>
    public string? Detail { get; set; }
}