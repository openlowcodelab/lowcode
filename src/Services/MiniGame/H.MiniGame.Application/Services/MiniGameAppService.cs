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
    /// <summary>配件线等级上限，与客户端 HillClimbContent.Parts 的 MaxLevel 对齐</summary>
    private const int MaxPartLevel = 5;

    private static readonly string[] PartCodes = ["engine", "suspension", "drivetrain", "tires", "fuel", "nitro"];

    private readonly IRepository<GamePlayRecord, Guid> _playRecords;
    private readonly IRepository<HillClimbProfile, Guid> _hillClimbProfiles;
    private readonly IRepository<HillClimbMapRecord, Guid> _hillClimbMapRecords;
    private readonly IRepository<HillClimbVehiclePart, Guid> _hillClimbVehicleParts;
    private readonly IRepository<ContraProfile, Guid> _contraProfiles;
    private readonly IRepository<ContraStageRecord, Guid> _contraStageRecords;

    public MiniGameAppService(
        IRepository<GamePlayRecord, Guid> playRecords,
        IRepository<HillClimbProfile, Guid> hillClimbProfiles,
        IRepository<HillClimbMapRecord, Guid> hillClimbMapRecords,
        IRepository<HillClimbVehiclePart, Guid> hillClimbVehicleParts,
        IRepository<ContraProfile, Guid> contraProfiles,
        IRepository<ContraStageRecord, Guid> contraStageRecords)
    {
        _playRecords = playRecords;
        _hillClimbProfiles = hillClimbProfiles;
        _hillClimbMapRecords = hillClimbMapRecords;
        _hillClimbVehicleParts = hillClimbVehicleParts;
        _contraProfiles = contraProfiles;
        _contraStageRecords = contraStageRecords;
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

    // ---- 登山赛车进度 ----

    public async Task<BaseOutput<HillClimbProfileDto>> GetHillClimbProfileAsync(string? playerName)
    {
        var profile = await FindOrCreateProfileAsync(playerName);
        return new(await ToDtoAsync(profile));
    }

    public async Task<BaseOutput<HillClimbProfileDto>> SaveHillClimbRunAsync(SaveHillClimbRunDto input)
    {
        var mapCode = TrimOrNull(input.MapCode) ?? throw new UserFriendlyException("场地编码不能为空");
        if (mapCode.Length > 32) mapCode = mapCode[..32];

        var profile = await FindOrCreateProfileAsync(input.PlayerName);
        profile.Coins += Math.Clamp(input.CoinsEarned, 0, 2000);
        profile.TotalRuns++;
        if (TrimOrNull(input.VehicleCode) is { } usedVehicle
            && SplitList(profile.UnlockedVehicles).Contains(usedVehicle, StringComparer.OrdinalIgnoreCase))
        {
            profile.VehicleCode = usedVehicle.Length > 32 ? usedVehicle[..32] : usedVehicle;
        }

        await _hillClimbProfiles.UpdateAsync(profile, autoSave: true);

        var meters = Math.Clamp(input.Meters, 0, 100000);
        var records = await _hillClimbMapRecords.GetQueryableAsync();
        var record = await AsyncExecuter.FirstOrDefaultAsync(
            records.Where(x => x.PlayerName == profile.PlayerName && x.MapCode == mapCode));

        if (record is null)
        {
            await _hillClimbMapRecords.InsertAsync(new HillClimbMapRecord
            {
                PlayerName = profile.PlayerName,
                MapCode = mapCode,
                BestMeters = meters,
                Cleared = input.Cleared,
                Runs = 1
            }, autoSave: true);
        }
        else
        {
            record.BestMeters = Math.Max(record.BestMeters, meters);
            record.Cleared |= input.Cleared;
            record.Runs++;
            await _hillClimbMapRecords.UpdateAsync(record, autoSave: true);
        }

        return new(await ToDtoAsync(profile));
    }

    public async Task<BaseOutput<HillClimbProfileDto>> BuyHillClimbItemAsync(BuyHillClimbItemDto input)
    {
        var code = TrimOrNull(input.Code) ?? throw new UserFriendlyException("编码不能为空");
        if (code.Length > 32) code = code[..32];

        // 报价与成绩上报采用同一套信任模型：目录在客户端，服务端只保证扣得起才扣、不越上限
        var cost = Math.Clamp(input.Cost, 0, 20000);
        var profile = await FindOrCreateProfileAsync(input.PlayerName);

        if (profile.Coins < cost)
            throw new UserFriendlyException($"金币不足，还需 {cost - profile.Coins} 金币");

        if (string.Equals(input.Kind, "vehicle", StringComparison.OrdinalIgnoreCase))
        {
            var owned = SplitList(profile.UnlockedVehicles).ToList();
            if (owned.Contains(code, StringComparer.OrdinalIgnoreCase))
                throw new UserFriendlyException("该车型已经拥有");

            owned.Add(code);
            profile.UnlockedVehicles = string.Join(',', owned.Distinct(StringComparer.OrdinalIgnoreCase));
            profile.VehicleCode = code;
        }
        else
        {
            var vehicleCode = TrimOrNull(input.VehicleCode) ?? throw new UserFriendlyException("升级配件需要指定车型");
            if (vehicleCode.Length > 32) vehicleCode = vehicleCode[..32];
            if (!SplitList(profile.UnlockedVehicles).Contains(vehicleCode, StringComparer.OrdinalIgnoreCase))
                throw new UserFriendlyException("还没有这辆车，先去车型面板里购买");

            var parts = await FindOrCreateVehiclePartsAsync(profile.PlayerName, vehicleCode);
            var level = LevelOf(parts, code);
            if (level < 0) throw new UserFriendlyException($"未知配件线：{code}");
            if (level >= MaxPartLevel) throw new UserFriendlyException("该配件已满级");

            SetLevel(parts, code, level + 1);
            await _hillClimbVehicleParts.UpdateAsync(parts, autoSave: true);
            profile.VehicleCode = vehicleCode;
        }

        profile.Coins -= cost;
        await _hillClimbProfiles.UpdateAsync(profile, autoSave: true);
        return new(await ToDtoAsync(profile));
    }

    // ---- 魂斗罗进度 ----

    public async Task<BaseOutput<ContraProfileDto>> GetContraProfileAsync(string? playerName)
    {
        var profile = await FindOrCreateContraProfileAsync(playerName);
        return new(await ToContraDtoAsync(profile));
    }

    public async Task<BaseOutput<ContraProfileDto>> SaveContraRunAsync(SaveContraRunDto input)
    {
        var stageCode = TrimOrNull(input.StageCode) ?? throw new UserFriendlyException("幕编码不能为空");
        if (stageCode.Length > 32) stageCode = stageCode[..32];

        var profile = await FindOrCreateContraProfileAsync(input.PlayerName);
        profile.TotalRuns++;
        profile.BestScore = Math.Max(profile.BestScore, Math.Max(0, input.Score));
        profile.CurrentStageCode = stageCode;

        // 摸到过哪把枪按累计记，死亡掉枪不影响收集；目录在客户端，服务端只钳长度
        var weapon = TrimOrNull(input.WeaponCode);
        if (weapon is not null)
        {
            if (weapon.Length > 32) weapon = weapon[..32];
            var owned = SplitList(profile.UnlockedWeapons).ToList();
            if (!owned.Contains(weapon, StringComparer.OrdinalIgnoreCase))
            {
                owned.Add(weapon);
                profile.UnlockedWeapons = string.Join(',', owned.Distinct(StringComparer.OrdinalIgnoreCase));
            }
        }

        await _contraProfiles.UpdateAsync(profile, autoSave: true);

        var records = await _contraStageRecords.GetQueryableAsync();
        var record = await AsyncExecuter.FirstOrDefaultAsync(
            records.Where(x => x.PlayerName == profile.PlayerName && x.StageCode == stageCode));

        if (record is null)
        {
            await _contraStageRecords.InsertAsync(new ContraStageRecord
            {
                PlayerName = profile.PlayerName,
                StageCode = stageCode,
                Cleared = input.Cleared,
                BestScore = Math.Max(0, input.Score),
                BestTimeSeconds = input.Cleared ? Math.Clamp(input.DurationSeconds, 0, 86400) : 0,
                BestKills = Math.Clamp(input.Kills, 0, 100000),
                Runs = 1
            }, autoSave: true);
        }
        else
        {
            record.Runs++;
            record.Cleared |= input.Cleared;
            record.BestScore = Math.Max(record.BestScore, Math.Max(0, input.Score));
            record.BestKills = Math.Max(record.BestKills, Math.Clamp(input.Kills, 0, 100000));
            if (input.Cleared)
            {
                var seconds = Math.Clamp(input.DurationSeconds, 0, 86400);
                record.BestTimeSeconds = record.BestTimeSeconds <= 0 ? seconds : Math.Min(record.BestTimeSeconds, seconds);
            }

            await _contraStageRecords.UpdateAsync(record, autoSave: true);
        }

        return new(await ToContraDtoAsync(profile));
    }

    private async Task<ContraProfile> FindOrCreateContraProfileAsync(string? playerName)
    {
        var name = TrimOrNull(playerName)
                   ?? TrimOrNull(CurrentUser?.UserName)
                   ?? TrimOrNull(CurrentUser?.Name)
                   ?? "匿名玩家";
        if (name.Length > 64) name = name[..64];

        var query = await _contraProfiles.GetQueryableAsync();
        var profile = await AsyncExecuter.FirstOrDefaultAsync(query.Where(x => x.PlayerName == name));
        if (profile is not null) return profile;

        profile = new ContraProfile { PlayerName = name };
        await _contraProfiles.InsertAsync(profile, autoSave: true);
        return profile;
    }

    private async Task<ContraProfileDto> ToContraDtoAsync(ContraProfile profile)
    {
        var records = await _contraStageRecords.GetQueryableAsync();
        var mine = await AsyncExecuter.ToListAsync(
            records.Where(x => x.PlayerName == profile.PlayerName));

        return new ContraProfileDto
        {
            PlayerName = profile.PlayerName,
            ClearedCount = mine.Count(x => x.Cleared),
            CurrentStageCode = profile.CurrentStageCode,
            UnlockedWeapons = profile.UnlockedWeapons,
            BestScore = profile.BestScore,
            TotalRuns = profile.TotalRuns,
            Stages = mine.Select(x => new ContraStageProgressDto
            {
                StageCode = x.StageCode,
                Cleared = x.Cleared,
                BestScore = x.BestScore,
                BestTimeSeconds = x.BestTimeSeconds,
                BestKills = x.BestKills,
                Runs = x.Runs
            }).ToList()
        };
    }

    private async Task<HillClimbVehiclePart> FindOrCreateVehiclePartsAsync(string playerName, string vehicleCode)
    {
        var query = await _hillClimbVehicleParts.GetQueryableAsync();
        var parts = await AsyncExecuter.FirstOrDefaultAsync(
            query.Where(x => x.PlayerName == playerName && x.VehicleCode == vehicleCode));
        if (parts is not null) return parts;

        parts = new HillClimbVehiclePart { PlayerName = playerName, VehicleCode = vehicleCode };
        await _hillClimbVehicleParts.InsertAsync(parts, autoSave: true);
        return parts;
    }

    private async Task<HillClimbProfile> FindOrCreateProfileAsync(string? playerName)
    {
        var name = TrimOrNull(playerName)
                   ?? TrimOrNull(CurrentUser?.UserName)
                   ?? TrimOrNull(CurrentUser?.Name)
                   ?? "匿名玩家";
        if (name.Length > 64) name = name[..64];

        var query = await _hillClimbProfiles.GetQueryableAsync();
        var profile = await AsyncExecuter.FirstOrDefaultAsync(query.Where(x => x.PlayerName == name));
        if (profile is not null) return profile;

        profile = new HillClimbProfile { PlayerName = name };
        await _hillClimbProfiles.InsertAsync(profile, autoSave: true);
        return profile;
    }

    private async Task<HillClimbProfileDto> ToDtoAsync(HillClimbProfile profile)
    {
        var records = await _hillClimbMapRecords.GetQueryableAsync();
        var mine = await AsyncExecuter.ToListAsync(
            records.Where(x => x.PlayerName == profile.PlayerName));

        var partRows = await _hillClimbVehicleParts.GetQueryableAsync();
        var myParts = await AsyncExecuter.ToListAsync(
            partRows.Where(x => x.PlayerName == profile.PlayerName));

        return new HillClimbProfileDto
        {
            PlayerName = profile.PlayerName,
            Coins = profile.Coins,
            VehicleCode = profile.VehicleCode,
            UnlockedVehicles = SplitList(profile.UnlockedVehicles),
            VehicleParts = myParts.Select(row => new HillClimbVehiclePartsDto
            {
                VehicleCode = row.VehicleCode,
                Parts = PartCodes.Select(code => new HillClimbPartDto { Code = code, Level = Math.Max(0, LevelOf(row, code)) }).ToArray()
            }).ToArray(),
            Maps = mine.Select(x => new HillClimbMapProgressDto
            {
                Code = x.MapCode,
                BestMeters = x.BestMeters,
                Cleared = x.Cleared,
                Runs = x.Runs
            }).ToArray(),
            TotalRuns = profile.TotalRuns
        };
    }

    private static string[] SplitList(string csv) =>
        string.IsNullOrWhiteSpace(csv)
            ? []
            : csv.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

    private static int LevelOf(HillClimbVehiclePart p, string code) => code.ToLowerInvariant() switch
    {
        "engine" => p.EngineLevel,
        "suspension" => p.SuspensionLevel,
        "drivetrain" => p.DrivetrainLevel,
        "tires" => p.TiresLevel,
        "fuel" => p.FuelLevel,
        "nitro" => p.NitroLevel,
        _ => -1
    };

    private static void SetLevel(HillClimbVehiclePart p, string code, int level)
    {
        switch (code.ToLowerInvariant())
        {
            case "engine": p.EngineLevel = level; break;
            case "suspension": p.SuspensionLevel = level; break;
            case "drivetrain": p.DrivetrainLevel = level; break;
            case "tires": p.TiresLevel = level; break;
            case "fuel": p.FuelLevel = level; break;
            case "nitro": p.NitroLevel = level; break;
        }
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