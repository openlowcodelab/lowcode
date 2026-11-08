namespace H.MiniGame.Web.Components;

/// <summary>
/// 渲染器标识（来自玩法元数据 renderer 字段）→ Blazor 组件类型。
/// 这是元数据驱动里唯一需要写代码的映射：新增玩法时在此登记一次，
/// 之后游戏条目、表单、参数、路由全部由 JSON 元数据决定，无需再加 switch 分支。
/// </summary>
public static class GameRendererRegistry
{
    private static readonly Dictionary<string, Type> Renderers = new(StringComparer.OrdinalIgnoreCase)
    {
        ["snake"] = typeof(SnakeGame),
        ["game2048"] = typeof(Game2048),
        ["memory"] = typeof(MemoryGame),
        ["ticTacToe"] = typeof(TicTacToeGame),
        ["guessNumber"] = typeof(GuessNumberGame),
        ["minesweeper"] = typeof(MinesweeperGame),
        ["tetris"] = typeof(TetrisGame)
    };

    public static bool TryResolve(string? renderer, out Type componentType)
    {
        if (!string.IsNullOrWhiteSpace(renderer) && Renderers.TryGetValue(renderer.Trim(), out var type))
        {
            componentType = type;
            return true;
        }

        componentType = typeof(object);
        return false;
    }

    public static IReadOnlyCollection<string> Keys => Renderers.Keys;
}
