namespace H.MiniGame.Application.Contracts;

/// <summary>一局游戏的结算结果，由各游戏组件上报给游玩页</summary>
public sealed class GameOutcome
{
    /// <summary>游戏原始分，量纲因游戏而异，仅用于明细展示</summary>
    public int Score { get; set; }

    /// <summary>归一化到 0–1000 的综合分，跨游戏 / 跨难度可直接比较，排行榜用它聚合</summary>
    public int NormalizedScore { get; set; }

    /// <summary>win / lose / draw / complete</summary>
    public string Result { get; set; } = GameResults.Complete;

    /// <summary>补充说明，如「消除 3 行」「用了 7 次」</summary>
    public string? Detail { get; set; }

    public int DurationSeconds { get; set; }
}

/// <summary>服务端游戏白名单与各难度综合分参照值</summary>
public static class GameScoreCatalog
{
    private sealed record Definition(string Name, int EasyReference, int NormalReference, int HardReference);

    private static readonly Dictionary<string, Definition> Definitions = new(StringComparer.OrdinalIgnoreCase)
    {
        ["snake"] = new("贪吃蛇", 250, 500, 1000),
        ["minesweeper"] = new("扫雷", 290, 670, 1100),
        // 改成 8 世界 × 4 关连续推进后，一局分数是全程累计，参照值按「打完大部分世界」抬高
        ["super-mario"] = new("超级玛丽", 150000, 190000, 230000),
        ["tetris"] = new("俄罗斯方块", 4000, 8000, 16000),
        ["doudizhu"] = new("斗地主", 200, 360, 600),
        // 卡丁车换成拟真场地赛后，得分来源改成名次 + 圈速低于 par + 最快圈 + 超车 + 零接触，参照分按新口径重定
        ["racing"] = new("竞速赛车", 1300, 1550, 1800),
        // 登山赛车改成「分段长赛道 + 里程 + 金币 + 连翻 + 登顶」composite 分后，参照分按新量纲抬高
        ["hill-climb"] = new("登山赛车", 1800, 2500, 3300),
        ["xiangqi"] = new("中国象棋", 620, 800, 980),
        ["gomoku"] = new("五子棋", 240, 300, 380),
        ["tank-battle"] = new("坦克大战", 4800, 7500, 10500),
        // 魂斗罗按「击毁 + 幕通关数 + 剩余命 + 用时」计分，参照分对应「打到第 4~6 幕的一局好局」
        ["contra"] = new("魂斗罗", 8000, 12000, 16000)
    };

    public static (string Name, int Reference)? Find(string? code, string? difficulty)
    {
        if (code is null || !Definitions.TryGetValue(code.Trim(), out var definition)) return null;
        var reference = GameDifficulty.Normalize(difficulty) switch
        {
            GameDifficulty.Easy => definition.EasyReference,
            GameDifficulty.Hard => definition.HardReference,
            _ => definition.NormalReference
        };
        return (definition.Name, reference);
    }
}

/// <summary>把各游戏量纲不同的原始分归一到统一的 0–1000 综合分</summary>
public static class GameScore
{
    public const int Max = 1000;

    /// <summary>reference 是该难度下「一局好局」的原始分参照值，达到即满 1000 分</summary>
    public static int Normalize(int raw, int reference) =>
        raw <= 0 || reference <= 0 ? 0 : Math.Clamp((int)Math.Round(raw * (double)Max / reference), 0, Max);

    /// <summary>归一分映射到大厅关卡等级 0–5（未玩为 0）</summary>
    public static int ToLevel(int normalized) => normalized switch
    {
        >= 900 => 5,
        >= 700 => 4,
        >= 500 => 3,
        >= 300 => 2,
        >= 100 => 1,
        _ => 0
    };
}

public static class GameResults
{
    public const string Win = "win";
    public const string Lose = "lose";
    public const string Draw = "draw";
    public const string Complete = "complete";

    public static string GetDisplayName(string? result) => result switch
    {
        Win => "获胜",
        Lose => "失败",
        Draw => "平局",
        _ => "完成"
    };

    public static string GetCssClass(string? result) => result switch
    {
        Win => "mg-tag-green",
        Lose => "mg-tag-orange",
        Draw => "mg-tag-purple",
        _ => "mg-tag-blue"
    };
}

/// <summary>全站统一的难度档位，游玩页切换、组件预设与成绩记录都使用这三个词</summary>
public static class GameDifficulty
{
    public const string Easy = "简单";
    public const string Normal = "中等";
    public const string Hard = "挑战";

    public static readonly string[] All = [Easy, Normal, Hard];

    public static string Normalize(string? value) => value?.Trim() switch
    {
        Easy or "easy" or "Easy" => Easy,
        Hard or "困难" or "hard" or "Hard" => Hard,
        Normal or "普通" or "normal" or "Normal" => Normal,
        _ => Normal
    };

    /// <summary>1 / 2 / 3，用于大厅与游玩页的难度强度条</summary>
    public static int Level(string? value) => Normalize(value) switch
    {
        Easy => 1,
        Hard => 3,
        _ => 2
    };

    public static string Summary(string? value) => Normalize(value) switch
    {
        Easy => "节奏更缓、范围更小，适合上手",
        Hard => "更快、更大，对手也更难缠",
        _ => "标准规则与节奏"
    };
}