using H.Abp.Application.Contracts;
using H.Util.Base;

namespace H.MiniGame.Application.Contracts;

/// <summary>
/// 小游戏服务：玩法元数据、游戏目录管理、大厅取数、成绩上报、游玩记录与排行榜。
/// 前端通过 IAppService 动态代理调用，无需手写 HttpClient。
/// </summary>
public interface IMiniGameAppService : IAppService
{
    /// <summary>读取声明式玩法元数据（管理页动态表单 / 游玩页渲染的数据源）</summary>
    Task<BaseOutput<GameSchemaSetDto>> GetSchemasAsync();

    /// <summary>按元数据补齐 / 刷新内置游戏条目</summary>
    Task<BaseOutput<SyncSchemasResultDto>> SyncSchemasAsync(SyncSchemasDto input);

    /// <summary>分页查询全部游戏（管理页）</summary>
    Task<BaseOutput<PagedResultDto<GameDto>>> GetListAsync(GameQueryDto input);

    /// <summary>查询大厅展示的已启用游戏（按排序值）</summary>
    Task<BaseOutput<GameDto[]>> GetEnabledAsync();

    /// <summary>按 Id 查询单个游戏（游玩页）</summary>
    Task<BaseOutput<GameDto>> GetAsync(Guid id);

    Task<BaseOutput<GameDto>> CreateAsync(CreateUpdateGameDto input);

    Task<BaseOutput<GameDto>> UpdateAsync(Guid id, CreateUpdateGameDto input);

    Task<BaseOutput> DeleteAsync(Guid id);

    /// <summary>一局结束：写入游玩记录、累加游玩次数并刷新最高分</summary>
    Task<BaseOutput<GameDto>> RecordPlayAsync(RecordGamePlayDto input);

    /// <summary>分页查询游玩记录</summary>
    Task<BaseOutput<PagedResultDto<PlayRecordDto>>> GetPlayRecordsAsync(PlayRecordQueryDto input);

    /// <summary>删除单条游玩记录</summary>
    Task<BaseOutput> DeletePlayRecordAsync(Guid id);

    /// <summary>按玩家聚合的排行榜</summary>
    Task<BaseOutput<LeaderboardItemDto[]>> GetLeaderboardAsync(LeaderboardQueryDto input);
}
