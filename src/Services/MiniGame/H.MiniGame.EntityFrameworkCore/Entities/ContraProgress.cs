using Volo.Abp.Domain.Entities.Auditing;
using Volo.Abp.MultiTenancy;

namespace H.MiniGame.EntityFrameworkCore;

/// <summary>
/// 魂斗罗的玩家进度：续玩位置、累计成绩与已解锁武器。
/// 幕目录、武器参数与 boss 数值都留在客户端，服务端只记账；幕编码不加白名单，加幕不用改后端。
/// </summary>
public class ContraProfile : CreationAuditedEntity<Guid>, IMultiTenant
{
    public virtual Guid? TenantId { get; set; }

    public string PlayerName { get; set; } = string.Empty;

    /// <summary>最后一局所在的幕编码，打开游戏时的续玩兜底</summary>
    public string CurrentStageCode { get; set; } = "jungle";

    /// <summary>逗号分隔的已解锁武器编码</summary>
    public string UnlockedWeapons { get; set; } = "rifle";

    public int BestScore { get; set; }

    public int TotalRuns { get; set; }
}

/// <summary>一幕的进度：是否打通、最佳得分与最佳用时</summary>
public class ContraStageRecord : CreationAuditedEntity<Guid>, IMultiTenant
{
    public virtual Guid? TenantId { get; set; }

    public string PlayerName { get; set; } = string.Empty;

    public string StageCode { get; set; } = string.Empty;

    public bool Cleared { get; set; }

    public int BestScore { get; set; }

    /// <summary>打通这一局的最短用时（秒），未通关时为 0</summary>
    public int BestTimeSeconds { get; set; }

    public int BestKills { get; set; }

    public int Runs { get; set; }
}
