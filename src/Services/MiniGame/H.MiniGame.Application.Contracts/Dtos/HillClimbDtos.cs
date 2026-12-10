namespace H.MiniGame.Application.Contracts;

/// <summary>
/// 登山赛车的跨局进度：金币、车型、各车型的配件等级与各场地最佳里程。
/// 场地 / 车型 / 配件的定义与价格都在客户端目录里，服务端只记账。
/// </summary>
public class HillClimbProfileDto
{
    public string PlayerName { get; set; } = string.Empty;

    /// <summary>当前持有金币</summary>
    public int Coins { get; set; }

    public string VehicleCode { get; set; } = "jeep";

    /// <summary>已拥有的车型编码，始终包含默认车型</summary>
    public string[] UnlockedVehicles { get; set; } = ["jeep"];

    /// <summary>每辆车各自一套配件等级；没出现过的车型按 0 级算</summary>
    public HillClimbVehiclePartsDto[] VehicleParts { get; set; } = [];

    public HillClimbMapProgressDto[] Maps { get; set; } = [];

    public int TotalRuns { get; set; }
}

/// <summary>某辆车的一套配件等级</summary>
public class HillClimbVehiclePartsDto
{
    public string VehicleCode { get; set; } = string.Empty;

    public HillClimbPartDto[] Parts { get; set; } = [];
}

/// <summary>一条配件线的当前等级</summary>
public class HillClimbPartDto
{
    public string Code { get; set; } = string.Empty;

    public int Level { get; set; }
}

/// <summary>单个场地的进度</summary>
public class HillClimbMapProgressDto
{
    public string Code { get; set; } = string.Empty;

    public int BestMeters { get; set; }

    /// <summary>是否在该场地登顶过，用于解锁下一张图</summary>
    public bool Cleared { get; set; }

    public int Runs { get; set; }
}

/// <summary>一局登山赛车结束时上报的进度增量（成绩本身走 RecordPlayAsync）</summary>
public class SaveHillClimbRunDto
{
    public string? PlayerName { get; set; }

    /// <summary>本局所在场地编码</summary>
    public string MapCode { get; set; } = string.Empty;

    /// <summary>本局使用的车型；必须是已拥有的车，用于把当前车型记回存档</summary>
    public string? VehicleCode { get; set; }

    /// <summary>本局捡到的金币，含翻转与里程碑奖励</summary>
    public int CoinsEarned { get; set; }

    /// <summary>本局里程</summary>
    public int Meters { get; set; }

    /// <summary>是否登顶</summary>
    public bool Cleared { get; set; }

    /// <summary>本局完成的空中翻转次数，仅用于展示与统计</summary>
    public int Flips { get; set; }
}

/// <summary>购买配件升级或解锁车型</summary>
public class BuyHillClimbItemDto
{
    public string? PlayerName { get; set; }

    /// <summary>part：升级一条配件线；vehicle：解锁一辆车</summary>
    public string Kind { get; set; } = "part";

    /// <summary>配件线编码或车型编码</summary>
    public string Code { get; set; } = string.Empty;

    /// <summary>升级配件时所属的车型；必须是已拥有的车</summary>
    public string? VehicleCode { get; set; }

    /// <summary>客户端目录算出的报价，服务端只做区间校验后扣币</summary>
    public int Cost { get; set; }
}
