namespace H.MiniGame.Web.Components;

/// <summary>
/// 登山赛车的内容目录：场地、车型、配件线全部在客户端硬编码，
/// 服务端只保存玩家进度（金币、已购车型、配件等级、各场地最佳里程）。
/// </summary>
public static class HillClimbContent
{
    /// <summary>场地：地形振幅 / 频率 / 抓地 / 重力 / 补给密度 / 配色与装饰</summary>
    public sealed record MapDef(
        string Code,
        string Name,
        string Icon,
        double Amp,
        double Freq,
        double Grip,
        double Gravity,
        double FuelCanSpacing,
        string SkyTop,
        string SkyBottom,
        string GroundTop,
        string GroundBottom,
        string Edge,
        string Deco,
        bool Night,
        string? RequiresMap,
        string Hint);

    /// <summary>
    /// 车型：功率、限速、轴距、轮径、重心高度、抓地与油耗都是基准值，配件在其上叠加；
    /// Shape 决定车身画法，DriverX / DriverY 是司机头部在车身坐标里的位置（y 向下为正，头部决定「脖子摔断」判定）
    /// </summary>
    public sealed record VehicleDef(
        string Code,
        string Name,
        string Icon,
        string Shape,
        double Power,
        double Vmax,
        double WheelBase,
        double WheelRadius,
        double Ride,
        double Grip,
        double FuelBurn,
        int Price,
        double DriverX,
        double DriverY,
        string Body,
        string Trim,
        string Blurb);

    /// <summary>配件线：MaxLevel 级，效果按等级线性叠加，价格按等级指数增长</summary>
    public sealed record PartDef(
        string Code,
        string Name,
        string Icon,
        string Effect,
        int MaxLevel,
        int BasePrice);

    public static readonly MapDef[] Maps =
    [
        new("country", "乡村土路", "🌾", 1.00, 1.00, 1.00, 1.00, 1000,
            "#8ec9ff", "#dff1ff", "#6bbf59", "#3c7d3a", "#2f6b2e", "tree", false, null,
            "默认场地：坡度均匀，燃料桶密集，适合练手与攒金币。"),

        new("desert", "沙漠沙丘", "🌵", 1.22, 0.82, 0.94, 1.00, 1250,
            "#ffd79a", "#fff3d6", "#e0b463", "#a97b32", "#8a5f22", "cactus", false, "country",
            "沙丘更高更缓，落地姿态差更容易翻；抓地略降，需要引擎与轮胎等级。"),

        new("highway", "高速公路", "🛣️", 0.55, 1.35, 1.10, 1.00, 1500,
            "#9fd0f0", "#eef7ff", "#6b7280", "#3f4652", "#2b3038", "sign", false, "desert",
            "起伏小但频率快，靠氮气冲极速；燃料桶稀疏，省油与限速都很关键。"),

        new("arctic", "雪山隘口", "🏔️", 1.35, 1.15, 0.74, 1.00, 1150,
            "#cfe4ff", "#f4fbff", "#d9e8f6", "#9db6cf", "#7c98b5", "pine", false, "highway",
            "冰面抓地只有七成四，四驱与轮胎等级不够就一直打滑；坡最陡，登顶最难。"),

        new("moon", "月面环形山", "🌙", 0.95, 0.62, 0.86, 0.32, 1400,
            "#070b1f", "#1b2a55", "#9aa3b8", "#4a5267", "#2f3646", "rock", true, "arctic",
            "重力只有三分之一，一脚油门能飞半个屏幕：空中时间与翻转的金币最多，但落地更考验姿态。")
    ];

    public static readonly VehicleDef[] Vehicles =
    [
        new("jeep", "越野吉普", "🚙", "jeep", 880, 520, 42, 13, 22, 1.00, 1.00, 0, 4, -34,
            "#d23f3f", "#7d1f1f", "各项均衡，重心适中，新手与冲榜都好用。"),

        new("bike", "越野摩托", "🏍️", "bike", 760, 600, 34, 12, 18, 0.85, 0.80, 900, 0, -40,
            "#2f6fb8", "#1b4a80", "最轻最省油、极速最高，但轴距短容易翘头，骑士头露在外面最怕翻车。"),

        new("van", "厢式货车", "🚚", "van", 1050, 430, 56, 14, 26, 1.10, 1.25, 2200, 14, -26,
            "#e0a13c", "#9c6a16", "扭矩大、轴距长最稳，陡坡起步不吃亏；司机坐在车厢里，代价是慢和费油。"),

        new("rally", "拉力赛车", "🏎️", "rally", 1020, 570, 44, 13, 20, 1.12, 1.10, 3200, 0, -26,
            "#f2f2f2", "#c0392b", "功率与极速都逼近上限，抓地扎实，适合高速场地冲榜。"),

        new("monster", "大脚卡车", "🛻", "monster", 980, 400, 48, 20, 30, 1.25, 1.30, 4500, 4, -38,
            "#3f9d6b", "#25664a", "轮径与抓地最大，几乎不挑落地姿态；极速最低，长距离场地吃亏。"),

        new("lander", "登月车", "🚀", "lander", 900, 380, 52, 17, 28, 0.95, 0.75, 6800, 0, -34,
            "#d8dee9", "#5b6b8c", "座舱罩住司机、最省油，在月面能飞很久；地球场地里又慢又飘。")
    ];

    public static readonly PartDef[] Parts =
    [
        new("engine", "引擎", "🔧", "每级功率 +9%", 5, 120),
        new("suspension", "悬挂", "🪛", "每级姿态更稳、落地容错 +0.12 rad", 5, 100),
        new("drivetrain", "四驱", "⚙️", "1 级起前轮也驱动，每级爬坡牵引 +7%", 5, 200),
        new("tires", "轮胎", "🛞", "每级抓地 +6%、限速 +3%", 5, 150),
        new("fuel", "油箱", "⛽", "每级油箱容量 +12%", 5, 140),
        new("nitro", "氮气", "🧪", "每级槽容量 +15、推力倍率 +5%", 5, 180)
    ];

    public static MapDef Map(string? code) => Maps.FirstOrDefault(m => m.Code == code) ?? Maps[0];

    public static VehicleDef Vehicle(string? code) => Vehicles.FirstOrDefault(v => v.Code == code) ?? Vehicles[0];

    public static PartDef? Part(string? code) => Parts.FirstOrDefault(p => p.Code == code);

    /// <summary>把某条配件线从 level 升到 level+1 的报价（指数增长，取整到 10）</summary>
    public static int PriceOf(string partCode, int level)
    {
        var def = Part(partCode);
        if (def is null || level < 0 || level >= def.MaxLevel) return 0;
        return (int)Math.Round(def.BasePrice * Math.Pow(2.1, level) / 10.0) * 10;
    }

    /// <summary>场地解锁链：乡村常开，其余要求前置场地登顶</summary>
    public static bool MapUnlocked(MapDef map, IEnumerable<string> clearedMaps)
        => map.RequiresMap is null || clearedMaps.Contains(map.RequiresMap, StringComparer.OrdinalIgnoreCase);

    /// <summary>氮气槽容量与推力倍率随配件等级变化，供物理与 HUD 共用</summary>
    public static (double Capacity, double Boost) Nitro(int nitroLevel) => (40 + 15 * nitroLevel, 1.35 + 0.05 * nitroLevel);

    /// <summary>油箱容量倍率，燃料条与补给量都按它换算</summary>
    public static double FuelScale(int fuelLevel) => 1 + 0.12 * fuelLevel;

    /// <summary>落地判定：车身与地面连线的最大夹角，悬挂等级越高越宽容</summary>
    public static double LandingTolerance(int suspensionLevel) => 1.6 + 0.12 * suspensionLevel;
}
