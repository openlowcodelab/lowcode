using H.Abp.Application.Contracts;
using H.MiniGame.Application.Contracts;
using H.MiniGame.EntityFrameworkCore;
using H.Util.Base;
using Microsoft.EntityFrameworkCore;
using Volo.Abp;
using Volo.Abp.Application.Services;
using Volo.Abp.Domain.Repositories;

namespace H.MiniGame.Application.Services;

/// <summary>
/// 小游戏成绩服务：成绩上报、游玩记录、排行榜与按游戏统计。
/// 游戏目录与玩法参数在客户端硬编码，服务端只校验并保存成绩快照。
/// </summary>
public class MiniGameAppService : ApplicationService, IMiniGameAppService
{
    private readonly IRepository<GamePlayRecord, Guid> _playRecords;

    public MiniGameAppService(IRepository<GamePlayRecord, Guid> playRecords)
    {
        _playRecords = playRecords;
    }

    public async Task<BaseOutput<GameStatsDto>> RecordPlayAsync(RecordGamePlayDto input)
    {
        var gameCode = TrimOrNull(input.GameCode)
            ?? throw new UserFriendlyException("游戏编码不能为空");
        var definition = GameScoreCatalog.Find(gameCode, input.Difficulty)
            ?? throw new UserFriendlyException("游戏编码无效");
        gameCode = gameCode.ToLowerInvariant();

        var playerName = TrimOrNull(input.PlayerName)
                         ?? TrimOrNull(CurrentUser?.UserName)
                         ?? TrimOrNull(CurrentUser?.Name)
                         ?? "匿名玩家";
        if (playerName.Length > 64) playerName = playerName[..64];

        var score = Math.Max(0, input.Score);
        var normalized = GameScore.Normalize(score, definition.Reference);
        var difficulty = GameDifficulty.Normalize(input.Difficulty);

        await _playRecords.InsertAsync(new GamePlayRecord
        {
            GameCode = gameCode,
            GameName = definition.Name,
            PlayerName = playerName,
            Score = score,
            NormalizedScore = normalized,
            Result = NormalizeResult(input.Result),
            Difficulty = difficulty,
            DurationSeconds = Math.Clamp(input.DurationSeconds, 0, 86400),
            Detail = TrimOrNull(input.Detail) is { } detail && detail.Length > 512 ? detail[..512] : TrimOrNull(input.Detail)
        }, autoSave: true);

        var query = (await _playRecords.GetQueryableAsync()).Where(x => x.GameCode == gameCode);
        return new(new GameStatsDto
        {
            GameCode = gameCode,
            PlayCount = await AsyncExecuter.CountAsync(query),
            BestScore = await AsyncExecuter.MaxAsync(query.Select(x => x.Score)),
            NormalizedBest = await AsyncExecuter.MaxAsync(query.Select(x => x.NormalizedScore))
        });
    }

    public async Task<BaseOutput<PagedResultDto<PlayRecordDto>>> GetPlayRecordsAsync(PlayRecordQueryDto input)
    {
        var query = await _playRecords.GetQueryableAsync();

        if (!string.IsNullOrWhiteSpace(input.GameCode))
        {
            var gameCode = input.GameCode.Trim().ToLowerInvariant();
            query = query.Where(x => x.GameCode == gameCode);
        }

        if (!string.IsNullOrWhiteSpace(input.PlayerName))
        {
            var player = input.PlayerName.Trim();
            query = query.Where(x => x.PlayerName.Contains(player));
        }

        if (!string.IsNullOrWhiteSpace(input.Result))
        {
            var result = NormalizeResult(input.Result);
            query = query.Where(x => x.Result == result);
        }

        if (!string.IsNullOrWhiteSpace(input.Difficulty))
        {
            var difficulty = GameDifficulty.Normalize(input.Difficulty);
            query = query.Where(x => x.Difficulty == difficulty);
        }

        if (!string.IsNullOrWhiteSpace(input.Filter))
        {
            var filter = input.Filter.Trim();
            query = query.Where(x => x.GameName.Contains(filter)
                                 || x.GameCode.Contains(filter)
                                 || x.PlayerName.Contains(filter)
                                 || (x.Detail != null && x.Detail.Contains(filter)));
        }

        var totalCount = await AsyncExecuter.CountAsync(query);
        var maxResult = input.MaxResultCount > 0 ? input.MaxResultCount : 10;
        var entities = await AsyncExecuter.ToListAsync(
            query.OrderByDescending(x => x.CreationTime).ThenByDescending(x => x.Id)
                 .Skip(input.SkipCount).Take(maxResult));

        var dtos = entities.Select(x => new PlayRecordDto
        {
            Id = x.Id,
            GameCode = x.GameCode,
            GameName = x.GameName,
            PlayerName = x.PlayerName,
            Score = x.Score,
            NormalizedScore = x.NormalizedScore,
            Result = x.Result,
            ResultName = GameResults.GetDisplayName(x.Result),
            Difficulty = x.Difficulty,
            DurationSeconds = x.DurationSeconds,
            Detail = x.Detail,
            CreationTime = x.CreationTime
        }).ToList();

        return new(new PagedResultDto<PlayRecordDto>(totalCount, dtos));
    }

    public async Task<BaseOutput> DeletePlayRecordAsync(Guid id)
    {
        await _playRecords.DeleteAsync(id);
        return new();
    }

    public async Task<BaseOutput<LeaderboardItemDto[]>> GetLeaderboardAsync(LeaderboardQueryDto input)
    {
        var query = await _playRecords.GetQueryableAsync();

        if (!string.IsNullOrWhiteSpace(input.GameCode))
        {
            var gameCode = input.GameCode.Trim().ToLowerInvariant();
            query = query.Where(x => x.GameCode == gameCode);
        }

        if (!string.IsNullOrWhiteSpace(input.Difficulty))
        {
            var difficulty = GameDifficulty.Normalize(input.Difficulty);
            query = query.Where(x => x.Difficulty == difficulty);
        }

        if (input.Days > 0)
        {
            var from = DateTime.Now.AddDays(-Math.Min(input.Days, 3650));
            query = query.Where(x => x.CreationTime >= from);
        }

        // 数据量不大时先取回再聚合，避免不同数据库对 GroupBy 条件求和的翻译差异
        var records = await AsyncExecuter.ToListAsync(query);
        var top = Math.Clamp(input.Top > 0 ? input.Top : 20, 1, 100);

        var items = records
            .GroupBy(x => x.PlayerName, StringComparer.OrdinalIgnoreCase)
            .Select(g => new
            {
                PlayerName = g.Key,
                Games = g.Count(),
                Wins = g.Count(x => x.Result == GameResults.Win),
                BestScore = g.Max(x => x.NormalizedScore),
                TotalScore = g.Sum(x => (long)x.NormalizedScore),
                LastPlayedAt = g.Max(x => x.CreationTime)
            })
            .OrderByDescending(x => x.BestScore)
            .ThenByDescending(x => x.TotalScore)
            .ThenBy(x => x.PlayerName, StringComparer.OrdinalIgnoreCase)
            .Take(top)
            .Select((x, index) => new LeaderboardItemDto
            {
                Rank = index + 1,
                PlayerName = x.PlayerName,
                Games = x.Games,
                Wins = x.Wins,
                BestScore = x.BestScore,
                TotalScore = x.TotalScore,
                AvgScore = x.Games == 0 ? 0 : (int)(x.TotalScore / x.Games),
                LastPlayedAt = x.LastPlayedAt
            })
            .ToArray();

        return new(items);
    }

    public async Task<BaseOutput<GameStatsDto[]>> GetGameStatsAsync()
    {
        var query = await _playRecords.GetQueryableAsync();
        var stats = await AsyncExecuter.ToListAsync(
            query.GroupBy(x => x.GameCode)
                 .Select(g => new GameStatsDto
                 {
                     GameCode = g.Key,
                     PlayCount = g.Count(),
                     BestScore = g.Max(x => x.Score),
                     NormalizedBest = g.Max(x => x.NormalizedScore)
                 }));
        return new(stats.ToArray());
    }

    private static string NormalizeResult(string? result) => result?.Trim().ToLowerInvariant() switch
    {
        GameResults.Win => GameResults.Win,
        GameResults.Lose => GameResults.Lose,
        GameResults.Draw => GameResults.Draw,
        _ => GameResults.Complete
    };

    private static string? TrimOrNull(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}