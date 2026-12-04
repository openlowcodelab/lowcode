using Volo.Abp.Domain.Entities.Auditing;
using Volo.Abp.MultiTenancy;

namespace H.MiniGame.EntityFrameworkCore;

/// <summary>
/// 登山赛车的玩家进度：金币、当前车型、已购车型与五条配件线的等级。
/// 场地进度另表存放，配置与价格留在客户端目录，服务端只记账。
/// </summary>
public class HillClimbProfile : CreationAuditedEntity<Guid>, IMultiTenant
{
    public virtual Guid? TenantId { get; set; }

    public string PlayerName { get; set; } = string.Empty;

    public int Coins { get; set; }

    public string VehicleCode { get; set; } = "jeep";

    /// <summary>逗号分隔的已拥有车型编码</summary>
    public string UnlockedVehicles { get; set; } = "jeep";

    public int EngineLevel { get; set; }

    public int SuspensionLevel { get; set; }

    public int DrivetrainLevel { get; set; }

    public int TiresLevel { get; set; }

    public int NitroLevel { get; set; }

    public int TotalRuns { get; set; }
}

/// <summary>一张场地的进度：最佳里程与是否登顶</summary>
public class HillClimbMapRecord : CreationAuditedEntity<Guid>, IMultiTenant
{
    public virtual Guid? TenantId { get; set; }

    public string PlayerName { get; set; } = string.Empty;

    public string MapCode { get; set; } = string.Empty;

    public int BestMeters { get; set; }

    public bool Cleared { get; set; }

    public int Runs { get; set; }
}
