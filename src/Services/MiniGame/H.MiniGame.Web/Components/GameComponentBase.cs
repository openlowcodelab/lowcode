using H.MiniGame.Application.Contracts;
using Microsoft.AspNetCore.Components;

namespace H.MiniGame.Web.Components;

/// <summary>
/// 所有玩法组件的统一契约：由游玩页通过 DynamicComponent 注入「元数据参数」与「结算回调」。
/// 组件本身不关心自己对应哪个数据库条目，也不直接与后端通信。
/// </summary>
public abstract class GameComponentBase : ComponentBase
{
    /// <summary>由元数据默认值 + 数据库覆盖值合并而成的运行参数</summary>
    [Parameter] public GameConfig? Config { get; set; }

    /// <summary>一局结束时上报结算结果</summary>
    [Parameter] public EventCallback<GameOutcome> OnFinished { get; set; }

    protected GameConfig Cfg => Config ?? new GameConfig();

    private DateTime StartedAt { get; set; } = DateTime.Now;

    /// <summary>开局 / 重开时调用，用于统计本局用时</summary>
    protected void MarkStart() => StartedAt = DateTime.Now;

    protected async Task ReportAsync(int score, string result = GameResults.Complete, string? detail = null)
    {
        if (!OnFinished.HasDelegate) return;

        await OnFinished.InvokeAsync(new GameOutcome
        {
            Score = Math.Max(0, score),
            Result = result,
            Detail = detail,
            DurationSeconds = (int)Math.Min(86400, Math.Max(0, (DateTime.Now - StartedAt).TotalSeconds))
        });
    }
}
