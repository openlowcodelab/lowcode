using H.MiniGame.Application.Contracts;
using Microsoft.AspNetCore.Components;
using Microsoft.AspNetCore.Components.Web;
using Microsoft.JSInterop;

namespace H.MiniGame.Web.Components;

/// <summary>
/// 所有玩法组件的统一契约：游玩页注入「难度档位」与「结算回调」，
/// 各组件在代码内定义三档难度预设。组件不关心路由，也不直接与后端通信。
/// </summary>
public abstract class GameComponentBase : ComponentBase
{
    [Inject] private IJSRuntime JS { get; set; } = default!;

    private IJSObjectReference? module;
    /// <summary>简单 / 中等 / 挑战，决定组件内的玩法预设</summary>
    [Parameter] public string Difficulty { get; set; } = GameDifficulty.Normal;

    /// <summary>一局结束时上报结算结果</summary>
    [Parameter] public EventCallback<GameOutcome> OnFinished { get; set; }

    /// <summary>归一化后的难度档位，预设查表用</summary>
    protected string Level => GameDifficulty.Normalize(Difficulty);

    private DateTime StartedAt { get; set; } = DateTime.Now;
    private bool reported;

    /// <summary>开局 / 重开时调用，用于统计本局用时，并允许新的一局再次结算</summary>
    protected void MarkStart()
    {
        StartedAt = DateTime.Now;
        reported = false;
    }

    /// <summary>点击游戏区任意位置（含方向按钮）后把键盘焦点找回，避免焦点落到昵称输入框后按键失效</summary>
    protected async Task RefocusAsync(ElementReference target)
    {
        try
        {
            module ??= await JS.InvokeAsync<IJSObjectReference>("import", "./_content/H.MiniGame.Web/js/mini-game.js");
            await module.InvokeVoidAsync("focus", target);
        }
        catch (Exception) { /* 预渲染阶段或组件已卸载，忽略 */ }
    }

    /// <summary>
    /// 把本游戏本难度的原始分归一到 0–1000。各组件用自己的难度参照值重写；
    /// 未重写时按上限截断，避免原始分（如 2048 可达数万）直接冲进排行榜。
    /// </summary>
    protected virtual int NormalizeScore(int raw) => Math.Clamp(raw, 0, GameScore.Max);

    /// <summary>一局只允许结算一次，防止定时器和按钮重复上报成绩</summary>
    protected async Task ReportAsync(int score, string result = GameResults.Complete, string? detail = null)
    {
        if (reported || !OnFinished.HasDelegate) return;
        reported = true;

        var finalScore = Math.Max(0, score);
        await OnFinished.InvokeAsync(new GameOutcome
        {
            Score = finalScore,
            NormalizedScore = NormalizeScore(finalScore),
            Result = result,
            Detail = detail,
            DurationSeconds = (int)Math.Min(86400, Math.Max(0, (DateTime.Now - StartedAt).TotalSeconds))
        });
    }

    /// <summary>达标后继续挑战（如 2048）时重新武装结算，续玩结束能再次上报最终成绩</summary>
    protected void AllowResettle() => reported = false;
}
