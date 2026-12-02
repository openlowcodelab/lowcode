using H.MiniGame.Application.Contracts;
using H.MiniGame.Web.Components;

namespace H.MiniGame.Web;

/// <summary>
/// 硬编码的游戏目录：新增游戏时在这里登记一条，并在 Play.razor 里补一个渲染分支。
/// 玩法参数（棋盘、节奏、对手强度）由各游戏组件内的三档难度预设决定。
/// </summary>
public static class GameCatalog
{
    /// <summary>
    /// 目录条目。Fullscreen 决定是否提供游戏区全屏：只给「画面被容器尺寸卡住、放大后确实更好玩」的场景类
    /// 与大桌面类游戏；2048、井字棋这类按固定格子算尺寸的棋盘，放大后只是多一圈留白，不给入口。
    /// </summary>
    public sealed record Entry(
        string Code,
        string Name,
        string Icon,
        string Category,
        string Difficulty,
        string Description,
        string HowToPlay,
        Func<string, string> Brief,
        bool Fullscreen = false);

    public static readonly Entry[] All =
    [
        new("snake", "贪吃蛇", "🐍", "经典", GameDifficulty.Normal,
            "方向键控制小蛇吃到食物，别撞墙也别咬到自己。",
            "点击棋盘或按方向键 / WASD 改变方向，空格键暂停或继续；每吃到一个食物加分。",
            d => $"{SnakeGame.Preset(d).Size}×{SnakeGame.Preset(d).Size} 棋盘 · {SnakeGame.Preset(d).TickMs}ms"),

        new("2048", "2048", "🧩", "经典", GameDifficulty.Hard,
            "滑动合并相同数字，凑出目标数字就算通关。",
            "按方向键或 WASD 移动所有方块，相同数字会合并，合并值累计为分数；凑出目标数字即通关，可继续挑战更高分。",
            d => $"{Game2048.Preset(d).Size}×{Game2048.Preset(d).Size} 棋盘 · 目标 {Game2048.Preset(d).Target}"),

        new("memory", "记忆翻牌", "🃏", "记忆", GameDifficulty.Easy,
            "翻开两张相同的牌即可消除，考验短时记忆力。",
            "翻开两张牌，图案相同即配对成功；全部配对完成结算，翻牌次数越少分数越高。",
            d => $"{MemoryGame.Preset(d).Pairs} 对卡牌 · {MemoryGame.Preset(d).PeekMs}ms"),

        new("tic-tac-toe", "井字棋", "⭕", "益智", GameDifficulty.Normal,
            "和电脑轮流落子，先连成一条线的一方获胜。",
            "你是 ⭕，点击空格落子，先横 / 竖 / 斜连成三子获胜；难度越高电脑越强。",
            d => $"3×3 棋盘 · 电脑{TicTacToeGame.AiName(d)}"),

        new("guess-number", "猜数字", "🔢", "益智", GameDifficulty.Easy,
            "系统想好一串数字，逐个用尽量少的次数猜中。",
            "输入候选区间内的数字并回车，系统提示「大了 / 小了」，候选区间会实时收窄；每个目标按 log₂ 范围给足次数，猜中越快得分越高，连续命中全部目标即通关。",
            d => $"范围 {GuessNumberGame.Preset(d).Min}~{GuessNumberGame.Preset(d).Max} · 连续 {GuessNumberGame.Preset(d).Targets} 个目标"),

        new("minesweeper", "扫雷", "💣", "益智", GameDifficulty.Hard,
            "根据数字推断地雷位置，把所有安全格都翻出来。",
            "左键翻开格子，右键插旗标记地雷。数字表示周围 8 格中的雷数；翻开所有非雷格即获胜。首次点击永远安全。",
            d => $"{MinesweeperGame.Preset(d).Rows}×{MinesweeperGame.Preset(d).Cols} 棋盘 · {MinesweeperGame.Preset(d).Mines} 雷"),

        new("super-mario", "超级玛丽", "M", "冒险", GameDifficulty.Normal,
            "原创像素风横版跳跃冒险，收集金币、躲避敌人并抵达城堡。",
            "← → / A D 移动，空格 / ↑ / W 跳跃，按住 Shift 加速，P 暂停，R 重开。踩敌人、顶问号砖块并收集金币，在时间结束前抵达城堡；挑战档会出现红色虚线激光干扰。",
            d => $"{SuperMarioGame.Preset(d).Lives} 条生命 · {SuperMarioGame.Preset(d).Time} 秒 · {(SuperMarioGame.Preset(d).Lasers ? "激光干扰" : "经典闯关")}", Fullscreen: true),

        new("tetris", "俄罗斯方块", "🧱", "经典", GameDifficulty.Hard,
            "旋转、平移下落方块，填满一行即可消除。",
            "← → 平移，↑ 旋转，↓ 加速下落，空格直接落底，P 暂停。每消除一行加分，方块堆到顶则结算。",
            d => $"{TetrisGame.Preset(d).Rows}×{TetrisGame.Preset(d).Cols} 棋盘 · {TetrisGame.Preset(d).TickMs}ms"),

        new("doudizhu", "斗地主", "🀄", "棋牌", GameDifficulty.Normal,
            "三人斗地主：叫地主、拿底牌，先出完手牌的一方获胜。",
            "先叫分（最高 3 分）定地主，地主独拿 3 张底牌。点击手牌选中、再点取消，空格出牌，Esc 不出，H 提示（挑战档关闭）。支持单张、对子、三带一 / 二、顺子、连对、飞机、四带二、炸弹与火箭；每个炸弹或火箭翻倍，春天再翻倍。",
            d => $"3 人局 · 17 张手牌 · 电脑{(DouDiZhuGame.Preset(d).AiSkill >= 80 ? "老手" : DouDiZhuGame.Preset(d).AiSkill >= 60 ? "熟手" : "新手")}", Fullscreen: true),

        new("spider", "蜘蛛纸牌", "🕷️", "棋牌", GameDifficulty.Normal,
            "经典蜘蛛纸牌：把同花色 K→A 依次接龙，收满八套即通关。",
            "点击一列末尾的同花色递减串即可整段搬走，目标是把牌接成同花色 K 到 A，凑满一整套自动收入右侧。牌堆共 5 组、每组 10 张，有空列时不能补牌。U 撤销、H 提示、D 补牌、N 新局。",
            d => $"{SpiderSolitaireGame.Preset(d).Suits} 花色 · 104 张 · 10 列", Fullscreen: true),

        new("racing", "狂飙赛车", "🏎️", "竞速", GameDifficulty.Normal,
            "多车道躲避车流，跑得越远、超车越多，得分越高。",
            "← → / A D 变道，↑ 给一脚油门，↓ 点刹，捡到 ⚡ 后按空格放氮气，P 暂停，R 重开。撞到车辆损失一条命并有短暂无敌，压到油桶只会打滑掉速；跑完目标里程即冲线。",
            d => $"{RacingGame.Preset(d).Lanes} 车道 · {RacingGame.Preset(d).Target} m · {RacingGame.Preset(d).Lives} 条命", Fullscreen: true),

        new("hill-climb", "登山赛车", "⛰️", "竞速", GameDifficulty.Normal,
            "油门冲过起伏的山地，控制重心别翻车，耗尽燃料或翻覆即结束。",
            "→ / D 给油门冲坡，← / A 刹车或下坡倒车。上坡别失速，腾空时踩油门压车头、刹车抬车头，落地姿态差太多会翻车。沿途捡 🪙 加分、⛽ 补燃料，跑到终点即登顶。",
            d => $"{HillClimbGame.Preset(d).Target} m 赛道 · 坡度 ×{HillClimbGame.Preset(d).Rough:0.##} · 燃料 {HillClimbGame.Preset(d).Fuel}", Fullscreen: true)
    ];

    public static Entry? Find(string? code) =>
        string.IsNullOrWhiteSpace(code)
            ? null
            : All.FirstOrDefault(x => string.Equals(x.Code, code.Trim(), StringComparison.OrdinalIgnoreCase));
}