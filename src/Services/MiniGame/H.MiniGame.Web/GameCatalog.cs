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
    /// 与大桌面类游戏；贪吃蛇、扫雷这类按固定格子算尺寸的棋盘，放大后只是多一圈留白，不给入口。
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

        new("minesweeper", "扫雷", "💣", "益智", GameDifficulty.Hard,
            "根据数字推断地雷位置，把所有安全格都翻出来。",
            "左键翻开格子，右键插旗标记地雷。数字表示周围 8 格中的雷数；翻开所有非雷格即获胜。首次点击永远安全。",
            d => $"{MinesweeperGame.Preset(d).Rows}×{MinesweeperGame.Preset(d).Cols} 棋盘 · {MinesweeperGame.Preset(d).Mines} 雷"),

        new("super-mario", "超级玛丽", "M", "冒险", GameDifficulty.Normal,
            "原创像素风横版跳跃冒险，8 个世界共 32 关，顶砖块、钻管道、游水底、闯城堡。",
            "← → / A D 移动，空格 / ↑ / W 跳跃（水底按住可连续划水），↓ / S 下蹲，按住 Shift 加速，X / J 发射火球，P 暂停，R 重开。顶问号砖出金币、蘑菇、火焰花与无敌星，大形态可顶碎砖块、受伤只缩小不掉命；踩栗子怪、踩乌龟出龟壳再踢飞连撞。带黑洞的管道顶部按住 ↓ 约半秒可进入金币密室，1-2 / 4-2 / 8-2 还藏着直达后面世界的传送区。地下、水底、高台、城堡各有玩法，城堡的坑是熔岩、还会转出火柱。过关自动接下一关，生命与分数一路带走；打完 8-4 才结算，中途耗尽生命可以从打到的那一关续关（分数保留、生命补满）。每一档的进度都会记住，下次进来直接从打到的那一关开打，想重头再来点「从 1-1 重新开始」。",
            d => $"{SuperMarioGame.Preset(d).Stages} 关 · {SuperMarioGame.Preset(d).Lives} 条生命 · 每关 {SuperMarioGame.Preset(d).Time} 秒 · {(SuperMarioGame.Preset(d).Lasers ? "激光干扰" : "经典闯关")}", Fullscreen: true),

        new("tetris", "俄罗斯方块", "🧱", "经典", GameDifficulty.Hard,
            "旋转、平移下落方块，填满一行即可消除。",
            "← → 平移，↑ 旋转，↓ 加速下落，空格直接落底，P 暂停。每消除一行加分，方块堆到顶则结算。",
            d => $"{TetrisGame.Preset(d).Rows}×{TetrisGame.Preset(d).Cols} 棋盘 · {TetrisGame.Preset(d).TickMs}ms"),

        new("doudizhu", "斗地主", "🀄", "棋牌", GameDifficulty.Normal,
            "三人斗地主：叫地主、拿底牌，先出完手牌的一方获胜。",
            "先叫分（最高 3 分）定地主，地主独拿 3 张底牌。点击手牌选中、再点取消，空格出牌，Esc 不出，H 提示（挑战档关闭）。支持单张、对子、三带一 / 二、顺子、连对、飞机、四带二、炸弹与火箭；每个炸弹或火箭翻倍，春天再翻倍。",
            d => $"3 人局 · 17 张手牌 · 电脑{(DouDiZhuGame.Preset(d).AiSkill >= 80 ? "老手" : DouDiZhuGame.Preset(d).AiSkill >= 60 ? "熟手" : "新手")}", Fullscreen: true),

        new("racing", "竞速赛车", "🏁", "竞速", GameDifficulty.Normal,
            "闭环场地赛：六速挡位、循迹刹车、外-内-外走线，跟对手抢每一个 0.1 秒。",
            "↑ / W 油门，↓ / S 刹车，← → / A D 转向，空格 手刹甩头发夹弯。六速自动箱按转速升挡，顶到红线断油，所以直道末端别拖挡；弯前看 100 / 50 / 30 距离牌收油降挡，路面虚线是外-内-外的理想赛车线。抓地力是有限预算：弯里带着刹车硬转方向会推头冲出弯道，出弯油门给早了会甩尾，超过阈值直接打转，松开方向等车头回正。压路肩车身会颠，压草地同时掉抓地与极速，撞护栏掉速一半并记一次事故；L 键可以把车放回赛车线，罚 2 秒并失去零接触奖励。跑完设定圈数按名次结算，圈速、最快圈与三段分段计时都会记下；起步抢跑罚 1.5 秒，P 暂停、R 重开、G 切换赛车线。",
            d => $"{CircuitRaceGame.Preset(d).Laps} 圈 · {CircuitRaceGame.Preset(d).Opponents} 名对手 · 时限 {CircuitRaceGame.Preset(d).TimeLimit} 秒", Fullscreen: true),

        new("hill-climb", "登山赛车", "⛰️", "竞速", GameDifficulty.Normal,
            "分段式长赛道冲山：缓丘、长坡、搓板路、石台阶、起跳台与必须飞越的深沟；五张场地 24 关阶梯，打穿后进入无尽段一路加长，六款车型、六条配件线，攒金币一路升级。",
            "→ / D 给油门冲坡，← / A 刹车或倒车，N / Shift 释放氮气（⚡ 罐补给，腾空转满一圈也回充）。赛道按场地特征一段段拼成，同一场地同一难度每次都是同一条路线：起跳台和深沟前会立 ⚠️ 并有文字提示，金币沿理想飞行线排成抛物线，照着捡落点就不会歪。腾空时踩油门抬车头、踩刹车压车头（与真车一致），车身越轻转得越快（摩托最灵活、货车拧不动）；转满一圈算一次翻转，同一跳连翻两圈以上按平方倍追加奖励，落地姿态贴合还有「完美落地」，腾空满 1 秒按秒发金币、飞得高另有奖励。燃料耗尽、司机头部触地、落地太歪或掉进深沟都会直接结束本局。每 100 m 有里程碑奖励。每张场地是一条 4～6 关的关卡阶梯，登顶上一关才开放下一关，越往后赛道越长、危险段子越密、燃料越紧；打穿整张图才解锁下一张，月面重力只有三分之一、能飞出半个屏幕。打穿之后进无尽段：关卡号继续往后、每关赛道再加 16%，只加长不再加难，适合专门刷里程与金币。P 暂停、R 重开、M 静音，出发前按 G 升级配件。",
            d => $"{HillClimbGame.Preset(d).Target} m 基准赛道 · 起伏 ×{HillClimbGame.Preset(d).Terrain:0.##} · 燃料 {HillClimbGame.Preset(d).Fuel}", Fullscreen: true),

        new("xiangqi", "中国象棋", "象", "棋牌", GameDifficulty.Normal,
            "红先黑后的完整象棋对局，马蹩腿、象塞眼、炮翻山、将帅照面都按规矩算。",
            "点自己的棋子选中，再点要去的交叉点落子，棋盘上不标落点，不合规则的点了没反应；再点一次别的子可换选。规则全做：马走日被腿别住、相走田被眼塞住、士不出九宫、炮要隔一个子才吃得着、将帅不能白脸照面；走子后若老将仍被攻击则该着法不让走。电脑用迭代加深 alpha-beta 加吃子静态搜索，按时间预算收手，简单档会故意挑次优着法。把黑方将死或困毙即获胜，U 悔棋（一次退两手）、R 重开。",
            d => $"最深 {XiangqiGame.Preset(d).Depth} 层搜索 · 思考上限 {XiangqiGame.Preset(d).BudgetMs} ms", Fullscreen: true),

        new("gomoku", "五子棋", "⚫", "棋牌", GameDifficulty.Normal,
            "15 路棋盘抢先连成五子，三档棋力从随手下到能防双三。",
            "点交叉点落子，你执黑先行，横、竖、斜任意方向先连成五子即胜，连珠的那几条线会高亮。电脑先抢自己成五、再堵你的成五点，也会做活三冲四，挑战档多算一层对手应对来防双三双四。U 悔棋一次退回你和电脑各一手，R 重开；结算后计分按手数快慢与悔棋次数增减。",
            d => $"{GomokuGame.Preset(d).Size}×{GomokuGame.Preset(d).Size} 棋盘 · 看 {GomokuGame.Preset(d).Lookahead} 层 · 思考 {GomokuGame.Preset(d).ThinkMs} ms"),

        new("tank-battle", "坦克大战", "🛡️", "动作", GameDifficulty.Normal,
            "守住底部的老鹰基地，逐波清空来袭的敌方坦克。",
            "↑ ↓ ← → / WASD 驾驶，按住会一直朝那个方向开，松手即停；空格 / J 开炮，按住同样连发。不想一直按着就点侧栏的「自动开炮」或按 F 键，坦克会按冷却自动射击，这个设置会记住。砖墙能一层层打碎，钢墙打不动；水面挡坦克但炮弹能飞过，草地可以把车藏住。敌方坦克会巡游、对齐车道后朝你或基地开火，紫色重坦要吃两发。你的炮弹能和敌弹在空中对消，每波清空后进入下一波，基地被炸或生命耗尽即败，P 暂停、R 重开。",
            d => $"{TankBattleGame.Preset(d).Waves} 波来袭 · 同屏最多 {TankBattleGame.Preset(d).EnemiesPerWave} 辆 · {TankBattleGame.Preset(d).Lives} 条命", Fullscreen: true),

        new("contra", "魂斗罗", "🪖", "动作", GameDifficulty.Normal,
            "横版跑动射击：八向开枪、一击即死、军械舱换枪，8 幕一路打到异型巢穴，每幕一个关底 boss。",
            "← → / A D 跑动，空格 / J 跳，↓ 下蹲贴地扫，↑ 朝正上打、↑ + 方向斜上、↓ + 方向斜下；Z / K 开枪（按住连发），X / N 手雷清屏。打爆横飞的军械舱掉武器箱：M 机关枪、S 五路霰弹、F 穿透火焰、L 细长激光，死一次掉回步枪，掉在地上的枪包还能跑回去捡。中弹、被撞、掉坑、进熔岩都是一击即死，共三条命，按检查点复活。打通一幕自动接下一幕，关底 boss 身上有亮点的弱点部位，打弱点伤害翻倍；全部 8 幕打完才算通关。进度按玩家名记在服务端，下次打开直接落回上次那一幕，已通关的幕可以在「选幕」里重打。P 暂停、R 重打本幕。",
            d => $"{ContraStages.Count} 幕 · 生命 {ContraGame.Preset(d).Lives} · 手雷 {ContraGame.Preset(d).Bombs} · 敌人血量 ×{ContraGame.Preset(d).EnemyHp:0.##}", Fullscreen: true)
    ];

    public static Entry? Find(string? code) =>
        string.IsNullOrWhiteSpace(code)
            ? null
            : All.FirstOrDefault(x => string.Equals(x.Code, code.Trim(), StringComparison.OrdinalIgnoreCase));
}