namespace H.MiniGame.Web.Components;

/// <summary>
/// 登山赛车的内容目录：场地、车型、配件线全部在客户端硬编码，
/// 服务端只保存玩家进度（金币、已购车型、配件等级、各场地最佳里程）。
/// </summary>
public static class HillClimbContent
{
    /// <summary>
    /// 场地：地形振幅 / 频率 / 抓地 / 重力 / 补给密度 / 配色与装饰。
    /// LengthScale 把难度基准长度放大成长短不同的赛道，Kinds 是「段子池 + 权重」，决定这条赛道由哪种地貌拼出来。
    /// Stages 是这张图上的关卡数：同一场地里关卡越往后赛道越长、危险段子越早出现且更密、燃料更紧。
    /// </summary>
    public sealed record MapDef(
        string Code,
        string Name,
        string Icon,
        double Amp,
        double Freq,
        double Grip,
        double Gravity,
        double FuelCanSpacing,
        double LengthScale,
        int Stages,
        string Kinds,
        string SkyTop,
        string SkyBottom,
        string GroundTop,
        string Surface,
        string GroundBottom,
        string Edge,
        string Deco,
        bool Night,
        string? RequiresMap,
        string Hint)
    {
        /// <summary>腾空时的重力倍率。地面重力本就打过折的场地（月面）再打折会飘得没边，所以按场地取</summary>
        public double AirGravityScale => Gravity < 0.6 ? 0.92 : 0.45;
    }

    /// <summary>
    /// 车型：功率、限速、轴距、轮径、重心高度、抓地与油耗都是基准值，配件在其上叠加；
    /// Mass 是车身重量，越重的车空中越难拧动、落地越吃悬挂；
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
        double Mass,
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
        new("country", "乡村土路", "🌾", 1.00, 1.00, 1.00, 1.00, 980, 1.00, 4,
            "roll:4,plateau:3,climb:2,down:2,ramp:2,whoop:2,ditch:1,ledge:1",
            "#8ec9ff", "#dff1ff", "#6bbf59", "#93e07a", "#3c7d3a", "#2f6b2e", "tree", false, null,
            "默认场地：缓丘为主，起跳台少、没有深沟，燃料桶密集，适合练手与攒金币。"),

        new("desert", "沙漠沙丘", "🌵", 1.22, 0.82, 0.94, 1.00, 1180, 1.16, 4,
            "roll:3,climb:3,down:2,plateau:2,ramp:2,whoop:3,ditch:2,gap:1",
            "#ffd79a", "#fff3d6", "#e0b463", "#f2d191", "#a97b32", "#8a5f22", "cactus", false, "country",
            "沙丘更高更长，连绵的搓板路能把车抛起来；抓地略降，落地姿态差更容易翻。"),

        new("highway", "高速公路", "🛣️", 0.62, 1.35, 1.10, 1.00, 1320, 1.24, 5,
            "roll:2,plateau:3,climb:2,down:2,ramp:3,whoop:2,gap:2,ledge:1",
            "#9fd0f0", "#eef7ff", "#6b7280", "#98a1ad", "#3f4652", "#2b3038", "sign", false, "desert",
            "起伏小但节奏快，高架断裂处的深沟必须全速飞越；燃料桶稀疏，省油与限速都很关键。"),

        new("arctic", "雪山隘口", "🏔️", 1.35, 1.15, 0.74, 1.00, 1080, 1.30, 5,
            "climb:3,down:3,roll:2,ledge:2,ramp:2,ditch:2,gap:1,plateau:1",
            "#cfe4ff", "#f4fbff", "#d9e8f6", "#ffffff", "#9db6cf", "#7c98b5", "pine", false, "highway",
            "冰面抓地只有七成四，四驱与轮胎等级不够就一直打滑；石台阶最陡，登顶最难。"),

        new("moon", "月面环形山", "🌙", 1.00, 0.62, 0.86, 0.32, 1280, 1.40, 6,
            "roll:2,ramp:4,gap:3,ditch:2,ledge:2,whoop:1,plateau:1",
            "#070b1f", "#1b2a55", "#9aa3b8", "#c2c9da", "#4a5267", "#2f3646", "rock", true, "arctic",
            "重力只有三分之一，环形山之间一道接一道的深沟：一脚油门能飞半个屏幕，空中金币最多，但落地更考验姿态。")
    ];

    public static readonly VehicleDef[] Vehicles =
    [
        new("jeep", "越野吉普", "🚙", "jeep", 880, 520, 42, 13, 22, 1.00, 1.00, 1.00, 0, 4, -34,
            "#d23f3f", "#7d1f1f", "各项均衡，重心适中，新手与冲榜都好用。"),

        new("bike", "越野摩托", "🏍️", "bike", 760, 600, 34, 12, 18, 0.85, 0.80, 0.72, 900, 0, -40,
            "#2f6fb8", "#1b4a80", "最轻最省油、极速最高，空中一踩就转、最容易刷翻转；但轴距短容易翘头，骑士头露在外面最怕翻车。"),

        new("van", "厢式货车", "🚚", "van", 1050, 430, 56, 14, 26, 1.10, 1.25, 1.45, 2200, 14, -26,
            "#e0a13c", "#9c6a16", "扭矩大、轴距长最稳，陡坡起步不吃亏；重得像砖，落地容错低、空中基本拧不动。"),

        new("rally", "拉力赛车", "🏎️", "rally", 1020, 570, 44, 13, 20, 1.12, 1.10, 0.92, 3200, 0, -26,
            "#f2f2f2", "#c0392b", "功率与极速都逼近上限，抓地扎实又轻，适合高速场地冲榜与连续起跳。"),

        new("monster", "大脚卡车", "🛻", "monster", 980, 400, 48, 20, 30, 1.25, 1.30, 1.30, 4500, 4, -38,
            "#3f9d6b", "#25664a", "轮径与抓地最大，几乎不挑落地姿态；极速最低，长距离场地吃亏。"),

        new("lander", "登月车", "🚀", "lander", 900, 380, 52, 17, 28, 0.95, 0.75, 1.10, 6800, 0, -34,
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

    public static MapDef Map(string? code) => Maps.FirstOrDefault(m => m.Code == BaseCode(code)) ?? Maps[0];

    // ---- 关卡阶梯 ----
    //
    // 关卡不另开表：进度表里一行就是一关，编码就是「场地-关卡」。服务端只认场地编码是非空字符串、
    // 不校验白名单，所以加长加难都不用改后端、也不用出迁移。
    // 旧存档里那些裸编码行（"country"）当年记的是「这张图登顶过」，展开成该图全部关卡，老玩家进度不会清零。
    //
    // Stages 只是「有名字的那几关」：打穿之后阶梯并不封顶，关卡号一路往上走，每多一关赛道再加
    // EndlessGrowth 倍基准长度，而危险段子密度与燃料曲线封顶在末关——无限的是长度，不是难度，
    // 否则无尽段会变成「又长又刁」，一局跑不完也活该跑不完的那种。

    /// <summary>无尽段每多一关，赛道在场地基准上再追加的长度倍率</summary>
    public const double EndlessGrowth = 0.16;

    /// <summary>第 stage 关在进度表里的编码</summary>
    public static string StageKey(MapDef map, int stage) => $"{map.Code}-{AtLeastFirst(stage)}";

    /// <summary>「3-2」这种场地序号-关卡号标签，选关列表与结算卡都用它</summary>
    public static string StageTag(MapDef map, int stage) => $"{Array.IndexOf(Maps, map) + 1}-{AtLeastFirst(stage)}";

    /// <summary>是否已经跑进该场地命名阶梯之外的无尽段</summary>
    public static bool IsEndless(MapDef map, int stage) => stage > map.Stages;

    /// <summary>把进度编码解析回 (场地, 关卡)；裸编码按该场地的最后一关算</summary>
    public static (MapDef Map, int Stage) ParseStage(string? code)
    {
        var map = Map(code);
        return TryGetStage(code, out var stage) ? (map, AtLeastFirst(stage)) : (map, map.Stages);
    }

    /// <summary>已登顶的关卡集合：登顶第 N 关视为前 N 关都过了</summary>
    public static HashSet<string> ExpandCleared(IEnumerable<string?> codes)
    {
        var set = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var code in codes)
        {
            var (map, stage) = ParseStage(code);
            for (var s = 1; s <= stage; s++) set.Add(StageKey(map, s));
        }

        return set;
    }

    /// <summary>关卡解锁：首关随场地开放，其余要求上一关登顶</summary>
    public static bool StageUnlocked(MapDef map, int stage, HashSet<string> cleared)
        => AtLeastFirst(stage) <= 1 || cleared.Contains(StageKey(map, stage - 1));

    /// <summary>场地解锁链：乡村常开，其余要求前置场地的最后一关（命名阶梯末尾）登顶</summary>
    public static bool MapUnlocked(MapDef map, HashSet<string> cleared)
    {
        if (map.RequiresMap is null) return true;
        var prev = Map(map.RequiresMap);
        return cleared.Contains(StageKey(prev, prev.Stages));
    }

    /// <summary>
    /// 切到某张图时停在哪一关：已登顶的连续前缀之后就是当前关。
    /// 打穿了命名阶梯也会继续往无尽段走，所以这里不封顶
    /// </summary>
    public static int ResumeStage(MapDef map, HashSet<string> cleared)
    {
        var stage = 1;
        while (cleared.Contains(StageKey(map, stage))) stage++;
        return stage;
    }

    /// <summary>赛道长度倍率：首关约四分之三，到末关略超场地基准，之后每关再追加 EndlessGrowth</summary>
    public static double StageLength(MapDef map, int stage) =>
        0.74 + 0.38 * StageT(map, stage) + EndlessGrowth * Math.Max(0, AtLeastFirst(stage) - map.Stages);

    /// <summary>
    /// 危险段子强度，只喂给地形生成器。它只提前深沟/搓板路的出现位置、加密它们的比重，
    /// 不改沟宽与台唇角度 —— 深沟是按标称射程挖的，一改就可能飞不过去，那关就成了死关
    /// </summary>
    public static double StageRisk(MapDef map, int stage) => 0.70 + 0.55 * StageT(map, stage);

    /// <summary>起始燃料倍率：越往后油箱越紧，到末关收手（无尽段只加长，不再克油箱）</summary>
    public static double StageFuel(MapDef map, int stage) => 1.10 - 0.11 * StageT(map, stage);

    /// <summary>保底燃料桶间距倍率：越往后补给越稀，同样到末关收手</summary>
    public static double StageSupply(MapDef map, int stage) => 0.90 + 0.35 * StageT(map, stage);

    /// <summary>难度曲线在末关封顶：无尽段靠长度延续挑战，risk / 燃料这些不再往深里走</summary>
    private static double StageT(MapDef map, int stage) =>
        map.Stages <= 1 ? 1 : Math.Clamp((AtLeastFirst(stage) - 1) / (double)(map.Stages - 1), 0, 1);

    private static int AtLeastFirst(int stage) => Math.Max(1, stage);

    private static string? BaseCode(string? code)
    {
        if (code is null || !TryGetStage(code, out _)) return code;
        return code[..code.LastIndexOf('-')];
    }

    private static bool TryGetStage(string? code, out int stage)
    {
        stage = 0;
        if (code is null) return false;
        var i = code.LastIndexOf('-');
        // i > 0：场地编码自己是不会带连字符的（country / desert / highway / arctic / moon），
        // 带后缀且后缀是数字才认作关卡号
        return i > 0 && i < code.Length - 1 && int.TryParse(code[(i + 1)..], out stage);
    }

    public static VehicleDef Vehicle(string? code) => Vehicles.FirstOrDefault(v => v.Code == code) ?? Vehicles[0];

    public static PartDef? Part(string? code) => Parts.FirstOrDefault(p => p.Code == code);

    /// <summary>把某条配件线从 level 升到 level+1 的报价（指数增长，取整到 10）</summary>
    public static int PriceOf(string partCode, int level)
    {
        var def = Part(partCode);
        if (def is null || level < 0 || level >= def.MaxLevel) return 0;
        return (int)Math.Round(def.BasePrice * Math.Pow(2.1, level) / 10.0) * 10;
    }

    /// <summary>氮气槽容量与推力倍率随配件等级变化，供物理与 HUD 共用</summary>
    public static (double Capacity, double Boost) Nitro(int nitroLevel) => (40 + 15 * nitroLevel, 1.35 + 0.05 * nitroLevel);

    /// <summary>油箱容量倍率，燃料条与补给量都按它换算</summary>
    public static double FuelScale(int fuelLevel) => 1 + 0.12 * fuelLevel;

    /// <summary>落地判定：车身与地面连线的最大夹角，悬挂等级越高越宽容</summary>
    public static double LandingTolerance(int suspensionLevel) => 1.6 + 0.12 * suspensionLevel;
}
