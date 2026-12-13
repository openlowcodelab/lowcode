namespace H.MiniGame.Web.Components;

/// <summary>
/// 一幕的配色。按 FC 原版魂斗罗的分层取色：夜空 / 雪山脊 / 丛林树冠 / 草皮顶 / 巨石崖体 / 底部河水，
/// 每层一个色，场景里对应一条 path 或一个 pattern，换幕只换这张表。
/// </summary>
public sealed record ContraPalette(
    string Sky,
    string Mountain,
    string Snow,
    string Canopy,
    string CanopyDark,
    string Grass,
    string GrassDark,
    string Rock,
    string RockDark,
    string Water);

/// <summary>
/// 魂斗罗的一幕定义：卷轴方向、长度、配色、平台密度、敌人编成、关底 boss 与用时目标。
/// 全部留在客户端硬编码，服务端只记「哪一幕打通了、最佳得分与用时」，加幕不用改后端。
/// </summary>
public sealed record ContraStage(
    string Code,
    string Name,
    string Icon,
    bool Vertical,
    double Length,
    ContraPalette Pal,
    string Hazard,
    int Platforms,
    int Cover,
    string Spawns,
    string BossKind,
    string BossName,
    double BossHp,
    int Pods,
    int TimeTarget,
    string Brief);

public static class ContraPalettes
{
    /// <summary>第一幕丛林：黑夜 + 雪山 + 两层树冠 + 黄绿巨石 + 蓝水，照 FC 原版取色</summary>
    public static readonly ContraPalette Jungle = new(
        "#000000", "#7f8b9e", "#e8eef7", "#37b53a", "#0e5c15", "#5fd84a", "#1c7a24", "#a8ae4e", "#39421a", "#1f3ad0");

    public static readonly ContraPalette Base = new(
        "#050a16", "#4a566e", "#c9d6e6", "#5d6a80", "#2b3444", "#4f7fbf", "#26456f", "#7b8798", "#2c3444", "#16294a");

    public static readonly ContraPalette Falls = new(
        "#04182a", "#3f6f8c", "#dff0fb", "#2f7fc4", "#17527f", "#4ac1e0", "#1c6f96", "#4a6a86", "#1d3245", "#2f8fd0");

    public static readonly ContraPalette Hangar = new(
        "#080c16", "#3a4456", "#c2ccdd", "#6b7280", "#333a46", "#8d9aab", "#454f60", "#5d6a80", "#242b38", "#101a2e");

    public static readonly ContraPalette Snow = new(
        "#0d1826", "#6f8398", "#f2f7fc", "#2f7a5a", "#14493a", "#dff0f8", "#8fb4c8", "#9fb4c8", "#4f6478", "#3f7fb0");

    public static readonly ContraPalette Energy = new(
        "#0a0620", "#4a3f7d", "#cbb8ff", "#7a5fd0", "#3a2a6b", "#b39cff", "#5b4f95", "#5b4f95", "#241a45", "#3a2a6b");

    public static readonly ContraPalette Lava = new(
        "#1a0606", "#6b3a24", "#ffb46b", "#a03a18", "#5c1d0c", "#e07a2f", "#8c3f1c", "#6b4a3a", "#2a1420", "#e0562a");

    public static readonly ContraPalette Alien = new(
        "#04060e", "#3a2440", "#c8a8e8", "#6b3a8c", "#2f1a44", "#a05fc8", "#5c2f7a", "#4a3a5c", "#171024", "#2a1a3a");
}

public static class ContraStages
{
    public static readonly ContraStage[] All =
    [
        new("jungle", "丛林遭遇", "🌴", false, 5200, ContraPalettes.Jungle, "water",
            9, 10, "runner:7,shooter:5,turret:2,drone:3,bomber:1",
            "fort", "丛林要塞炮台", 120, 3, 78,
            "藤蔓与沙袋掩体间的开阔推进，第一幕的士兵还只会直线扑上来。"),

        new("base", "断桥基地", "🏗️", false, 5600, ContraPalettes.Base, "pit",
            12, 8, "runner:6,shooter:7,turret:4,drone:4,bomber:2,heavy:1",
            "gate", "装甲闸门", 150, 3, 86,
            "断裂的平台与深坑，跳错一格就掉下去；两侧炮塔会封住必经的落脚点。"),

        new("waterfall", "瀑布绝壁", "🌊", true, 3200, ContraPalettes.Falls, "water",
            16, 6, "runner:4,shooter:6,turret:5,drone:6,bomber:2",
            "fish", "瀑布鱼王", 170, 3, 92,
            "向上攀爬的纵卷幕：水雾遮视线，落脚点越往上越窄，鱼群从两侧掠过。"),

        new("hangar", "机库回廊", "🛠️", false, 5800, ContraPalettes.Hangar, "conveyor",
            13, 12, "runner:5,shooter:8,turret:6,drone:3,bomber:3,heavy:2",
            "tank", "机库装甲战车", 190, 4, 96,
            "传送带与钢梁把走廊切成一段段火力网，重装甲兵要吃三发。"),

        new("snow", "雪原兵站", "❄️", false, 6000, ContraPalettes.Snow, "ice",
            12, 9, "runner:8,shooter:7,turret:4,drone:6,bomber:3,heavy:2",
            "core", "雪原装甲核心", 210, 4, 100,
            "冰面刹不住脚，滑出边缘就掉进冰缝；风雪会把远处的枪声拖慢半拍。"),

        new("energy", "能量竖井", "⚡", true, 3600, ContraPalettes.Energy, "pit",
            18, 7, "runner:4,shooter:7,turret:7,drone:8,bomber:2,heavy:2",
            "tentacle", "触手机器", 240, 4, 108,
            "第二幕纵卷：电弧在井壁间跳动，触手会从平台底下先一步卷上来。"),

        new("lava", "熔岩通道", "🌋", false, 6200, ContraPalettes.Lava, "lava",
            14, 11, "runner:6,shooter:9,turret:6,drone:5,bomber:4,heavy:3",
            "colossus", "熔岩巨像", 260, 4, 116,
            "窄梁跨在熔岩上，掉下去直接带走一条命；自爆虫会贴着梁扑过来。"),

        new("alien", "异型巢穴", "👾", false, 6600, ContraPalettes.Alien, "none",
            13, 12, "runner:9,shooter:8,turret:5,drone:7,bomber:5,heavy:4",
            "alien", "异型心脏", 320, 5, 132,
            "最后一幕：卵袋会不停孵出小怪，心脏破壳后进入第二阶段，弹幕从两侧合拢。")
    ];

    public static int Count => All.Length;

    public static ContraStage At(int index) => All[Math.Clamp(index, 0, All.Length - 1)];

    public static int IndexOf(string? code)
    {
        if (string.IsNullOrWhiteSpace(code)) return 0;
        for (var i = 0; i < All.Length; i++)
            if (string.Equals(All[i].Code, code.Trim(), StringComparison.OrdinalIgnoreCase)) return i;
        return 0;
    }

    /// <summary>把 "runner:7,shooter:5" 这样的编成串解成「种类 → 数量」</summary>
    public static IEnumerable<(string Kind, int Count)> ParseSpawns(string spec)
    {
        foreach (var part in spec.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            var kv = part.Split(':', 2);
            if (kv.Length != 2 || !int.TryParse(kv[1], out var n) || n <= 0) continue;
            yield return (kv[0], n);
        }
    }
}
