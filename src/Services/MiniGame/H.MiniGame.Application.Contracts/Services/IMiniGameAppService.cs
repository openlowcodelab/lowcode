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
}