using H.Abp.Application.Contracts;
using H.Util.Base;

namespace H.MiniGame.Application.Contracts;

/// <summary>
/// 小游戏成绩服务：成绩上报、游玩记录与排行榜。
/// 游戏目录与玩法参数在客户端硬编码（GameCatalog + 各组件预设），服务端只存成绩。
/// 前端通过 IAppService 动态代理调用，无需手写 HttpClient。
/// </summary>
public interface IMiniGameAppService : IAppService
{
    /// <summary>一局结束：写入游玩记录，返回该游戏的最新统计</summary>
    Task<BaseOutput<GameStatsDto>> RecordPlayAsync(RecordGamePlayDto input);

    /// <summary>分页查询游玩记录</summary>
    Task<BaseOutput<PagedResultDto<PlayRecordDto>>> GetPlayRecordsAsync(PlayRecordQueryDto input);

    /// <summary>删除单条游玩记录</summary>
    Task<BaseOutput> DeletePlayRecordAsync(Guid id);

    /// <summary>按玩家聚合的排行榜</summary>
    Task<BaseOutput<LeaderboardItemDto[]>> GetLeaderboardAsync(LeaderboardQueryDto input);

    /// <summary>全部游戏的游玩次数与最高分</summary>
    Task<BaseOutput<GameStatsDto[]>> GetGameStatsAsync();

    /// <summary>登山赛车进度：金币、车型、配件等级与各场地最佳里程；无档案时返回初始档</summary>
    Task<BaseOutput<HillClimbProfileDto>> GetHillClimbProfileAsync(string? playerName);

    /// <summary>一局登山赛车结束：累加金币、刷新场地最佳里程与通关标记，返回最新进度</summary>
    Task<BaseOutput<HillClimbProfileDto>> SaveHillClimbRunAsync(SaveHillClimbRunDto input);

    /// <summary>购买配件升级或解锁车型；金币不足或已达上限时返回失败</summary>
    Task<BaseOutput<HillClimbProfileDto>> BuyHillClimbItemAsync(BuyHillClimbItemDto input);

    /// <summary>魂斗罗进度：续玩所在幕、已解锁武器与各幕最佳成绩；无档案时返回初始档</summary>
    Task<BaseOutput<ContraProfileDto>> GetContraProfileAsync(string? playerName);

    /// <summary>一局魂斗罗结束：刷新续玩位置、单幕最佳与武器收集，返回最新进度</summary>
    Task<BaseOutput<ContraProfileDto>> SaveContraRunAsync(SaveContraRunDto input);
}