using System.Text.Json;
using H.Abp.Application.Contracts;
using H.MiniGame.Application.Contracts;
using H.MiniGame.EntityFrameworkCore;
using H.Util.Base;
using Microsoft.EntityFrameworkCore;
using Volo.Abp;
using Volo.Abp.Application.Services;
using Volo.Abp.Domain.Repositories;

namespace H.MiniGame.Application;

/// <summary>
/// 小游戏服务：控制器只做参数解析，业务规则（元数据校验、编码唯一、种子数据、
/// 游玩记录、成绩与排行榜统计）都在这里。
/// </summary>
public class MiniGameAppService : ApplicationService, IMiniGameAppService
{
    private readonly IRepository<GameDefinition, Guid> _repository;
    private readonly IRepository<GamePlayRecord, Guid> _playRecords;
    private readonly GameSchemaSetDto _schemaSet;

    /// <summary>并发首次访问时只让一个请求写种子数据</summary>
    private static readonly SemaphoreSlim SeedLock = new(1, 1);

    public MiniGameAppService(
        IRepository<GameDefinition, Guid> repository,
        IRepository<GamePlayRecord, Guid> playRecords,
        GameSchemaProvider schemaProvider)
    {
        _repository = repository;
        _playRecords = playRecords;
        _schemaSet = schemaProvider.GetSchemas();
    }

    public Task<BaseOutput<GameSchemaSetDto>> GetSchemasAsync() => Task.FromResult(new BaseOutput<GameSchemaSetDto>(_schemaSet));

    public async Task<BaseOutput<SyncSchemasResultDto>> SyncSchemasAsync(SyncSchemasDto input)
    {
        var codes = input.Codes?
            .Where(x => !string.IsNullOrWhiteSpace(x))
            .Select(x => x.Trim())
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        var schemas = _schemaSet.Schemas
            .Where(x => codes is null || codes.Count == 0 || codes.Contains(x.Code))
            .ToArray();

        if (codes is { Count: > 0 } && schemas.Length != codes.Count)
        {
            var found = schemas.Select(x => x.Code).ToHashSet(StringComparer.OrdinalIgnoreCase);
            var missing = codes.FirstOrDefault(x => !found.Contains(x));
            if (missing is not null) throw new UserFriendlyException($"元数据里没有编码为 “{missing}” 的玩法");
        }

        var result = new SyncSchemasResultDto
        {
            SchemaCount = _schemaSet.Schemas.Length,
            Source = _schemaSet.Source
        };

        foreach (var schema in schemas)
        {
            var existing = await (await _repository.GetQueryableAsync())
                .FirstOrDefaultAsync(x => x.Code == schema.Code);

            if (existing is null)
            {
                await _repository.InsertAsync(new GameDefinition
                {
                    Code = schema.Code,
                    Name = schema.Name,
                    Icon = schema.Icon,
                    Category = schema.Category,
                    Renderer = schema.Renderer,
                    Description = schema.Description,
                    Difficulty = schema.Difficulty,
                    SortOrder = schema.SortOrder,
                    IsEnabled = true
                }, autoSave: true);
                result.Created++;
            }
            else if (input.RefreshExisting)
            {
                // 只刷新展示信息，保留人工配置的玩法参数、排序与上下架状态
                existing.Name = schema.Name;
                existing.Icon = schema.Icon;
                existing.Category = schema.Category;
                existing.Renderer = schema.Renderer;
                existing.Description = schema.Description;
                existing.Difficulty = schema.Difficulty;
                await _repository.UpdateAsync(existing, autoSave: true);
                result.Updated++;
            }
        }

        return new(result);
    }

    public async Task<BaseOutput<PagedResultDto<GameDto>>> GetListAsync(GameQueryDto input)
    {
        await EnsureSeededAsync();

        var query = await BuildQueryAsync(input);
        var totalCount = await AsyncExecuter.CountAsync(query);
        var maxResult = input.MaxResultCount > 0 ? input.MaxResultCount : 10;

        var entities = await AsyncExecuter.ToListAsync(
            query.OrderBy(x => x.SortOrder).ThenBy(x => x.CreationTime)
                 .Skip(input.SkipCount).Take(maxResult));

        var dtos = entities.Select(MapToDto).ToList();
        return new(new PagedResultDto<GameDto>(totalCount, dtos));
    }

    public async Task<BaseOutput<GameDto[]>> GetEnabledAsync()
    {
        await EnsureSeededAsync();

        var query = (await _repository.GetQueryableAsync()).Where(x => x.IsEnabled);
        var entities = await AsyncExecuter.ToListAsync(
            query.OrderBy(x => x.SortOrder).ThenBy(x => x.CreationTime));

        return new(entities.Select(MapToDto).ToArray());
    }

    public async Task<BaseOutput<GameDto>> GetAsync(Guid id)
    {
        await EnsureSeededAsync();
        var entity = await _repository.GetAsync(id);
        return new(MapToDto(entity));
    }

    public async Task<BaseOutput<GameDto>> CreateAsync(CreateUpdateGameDto input)
    {
        var schema = RequireSchema(input.Renderer);

        var code = string.IsNullOrWhiteSpace(input.Code)
            ? "game-" + Guid.NewGuid().ToString("N")[..8]
            : input.Code.Trim();
        await CheckCodeDuplicateAsync(code);

        var entity = new GameDefinition
        {
            Code = code,
            Name = ValidateName(input.Name),
            Icon = Fallback(input.Icon, schema.Icon),
            Category = Fallback(input.Category, schema.Category),
            Renderer = schema.Renderer,
            ConfigJson = NormalizeConfigJson(input.ConfigJson, schema),
            Description = TrimOrNull(input.Description),
            Difficulty = Fallback(input.Difficulty, schema.Difficulty),
            SortOrder = input.SortOrder,
            IsEnabled = input.IsEnabled
        };

        entity = await _repository.InsertAsync(entity, autoSave: true);
        return new(MapToDto(entity));
    }

    public async Task<BaseOutput<GameDto>> UpdateAsync(Guid id, CreateUpdateGameDto input)
    {
        var schema = RequireSchema(input.Renderer);
        var entity = await _repository.GetAsync(id);
        var code = string.IsNullOrWhiteSpace(input.Code) ? entity.Code : input.Code.Trim();

        if (!string.Equals(entity.Code, code, StringComparison.Ordinal))
        {
            await CheckCodeDuplicateAsync(code, id);
            entity.Code = code;
        }

        entity.Name = ValidateName(input.Name);
        entity.Icon = Fallback(input.Icon, schema.Icon);
        entity.Category = Fallback(input.Category, schema.Category);
        entity.Renderer = schema.Renderer;
        entity.ConfigJson = NormalizeConfigJson(input.ConfigJson, schema);
        entity.Description = TrimOrNull(input.Description);
        entity.Difficulty = Fallback(input.Difficulty, schema.Difficulty);
        entity.SortOrder = input.SortOrder;
        entity.IsEnabled = input.IsEnabled;

        entity = await _repository.UpdateAsync(entity, autoSave: true);
        return new(MapToDto(entity));
    }

    public async Task<BaseOutput> DeleteAsync(Guid id)
    {
        // 游玩记录是历史快照，游戏条目删除后仍保留，供排行榜回溯
        await _repository.DeleteAsync(id);
        return new();
    }

    public async Task<BaseOutput<GameDto>> RecordPlayAsync(RecordGamePlayDto input)
    {
        var entity = await _repository.GetAsync(input.GameId);
        var score = Math.Max(0, input.Score);

        var playerName = TrimOrNull(input.PlayerName)
                         ?? TrimOrNull(CurrentUser?.UserName)
                         ?? TrimOrNull(CurrentUser?.Name)
                         ?? "匿名玩家";
        if (playerName.Length > 64) playerName = playerName[..64];

        await _playRecords.InsertAsync(new GamePlayRecord
        {
            GameId = entity.Id,
            GameCode = entity.Code,
            GameName = entity.Name,
            Renderer = entity.Renderer,
            PlayerName = playerName,
            Score = score,
            Result = NormalizeResult(input.Result),
            DurationSeconds = Math.Clamp(input.DurationSeconds, 0, 86400),
            Detail = TrimOrNull(input.Detail) is { } detail && detail.Length > 512 ? detail[..512] : TrimOrNull(input.Detail),
            ConfigJson = entity.ConfigJson
        }, autoSave: true);

        entity.PlayCount++;
        if (score > entity.BestScore) entity.BestScore = score;

        entity = await _repository.UpdateAsync(entity, autoSave: true);
        return new(MapToDto(entity));
    }

    public async Task<BaseOutput<PagedResultDto<PlayRecordDto>>> GetPlayRecordsAsync(PlayRecordQueryDto input)
    {
        var query = await _playRecords.GetQueryableAsync();

        if (input.GameId.HasValue)
        {
            var gameId = input.GameId.Value;
            query = query.Where(x => x.GameId == gameId);
        }

        if (!string.IsNullOrWhiteSpace(input.PlayerName))
        {
            var player = input.PlayerName.Trim();
            query = query.Where(x => x.PlayerName.Contains(player));
        }

        if (!string.IsNullOrWhiteSpace(input.Renderer))
        {
            var renderer = input.Renderer.Trim();
            query = query.Where(x => x.Renderer == renderer);
        }

        if (!string.IsNullOrWhiteSpace(input.Result))
        {
            var result = NormalizeResult(input.Result);
            query = query.Where(x => x.Result == result);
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
            GameId = x.GameId,
            GameCode = x.GameCode,
            GameName = x.GameName,
            Renderer = x.Renderer,
            RendererName = SchemaOf(x.Renderer)?.Name ?? x.Renderer,
            PlayerName = x.PlayerName,
            Score = x.Score,
            Result = x.Result,
            ResultName = GameResults.GetDisplayName(x.Result),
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

        if (input.GameId.HasValue)
        {
            var gameId = input.GameId.Value;
            query = query.Where(x => x.GameId == gameId);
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
                BestScore = g.Max(x => x.Score),
                TotalScore = g.Sum(x => (long)x.Score),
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

    private async Task<IQueryable<GameDefinition>> BuildQueryAsync(GameQueryDto input)
    {
        var query = await _repository.GetQueryableAsync();

        if (!string.IsNullOrWhiteSpace(input.Filter))
        {
            var filter = input.Filter.Trim();
            query = query.Where(x => x.Name.Contains(filter)
                                 || x.Code.Contains(filter)
                                 || (x.Description != null && x.Description.Contains(filter)));
        }

        if (!string.IsNullOrWhiteSpace(input.Category))
        {
            var category = input.Category.Trim();
            query = query.Where(x => x.Category == category);
        }

        if (!string.IsNullOrWhiteSpace(input.Renderer))
        {
            var renderer = input.Renderer.Trim();
            query = query.Where(x => x.Renderer == renderer);
        }

        if (input.IsEnabled.HasValue)
        {
            query = query.Where(x => x.IsEnabled == input.IsEnabled.Value);
        }

        return query;
    }

    /// <summary>
    /// 首次访问用元数据写入内置玩法。放在这里而不是迁移里，是为了换数据库 / 清空数据后
    /// 大厅仍有游戏可玩；新增玩法用 SyncSchemasAsync 显式同步，不会把用户删掉的条目又加回来。
    /// </summary>
    private async Task EnsureSeededAsync()
    {
        if (await _repository.CountAsync() > 0) return;

        await SeedLock.WaitAsync();
        try
        {
            if (await _repository.CountAsync() > 0) return;

            var entities = _schemaSet.Schemas.Select(item => new GameDefinition
            {
                Code = item.Code,
                Name = item.Name,
                Icon = item.Icon,
                Category = item.Category,
                Renderer = item.Renderer,
                Description = item.Description,
                Difficulty = item.Difficulty,
                SortOrder = item.SortOrder,
                IsEnabled = true
            }).ToList();

            await _repository.InsertManyAsync(entities, autoSave: true);
        }
        finally
        {
            SeedLock.Release();
        }
    }

    private GameSchema RequireSchema(string? renderer)
    {
        var schema = SchemaOf(renderer);
        if (schema is null)
        {
            throw new UserFriendlyException($"未找到渲染器 “{renderer}”，请从已声明的玩法元数据中选择");
        }
        return schema;
    }

    private GameSchema? SchemaOf(string? renderer) => _schemaSet.Schemas.FirstOrDefault(
        x => string.Equals(x.Renderer, renderer, StringComparison.OrdinalIgnoreCase)
          || string.Equals(x.Code, renderer, StringComparison.OrdinalIgnoreCase));

    /// <summary>
    /// 按元数据里的参数定义收敛前端提交的配置：只保留已声明的键，数字按 min/max 裁剪，
    /// 下拉只允许枚举值，开关归一成 true/false。这样新增参数无需改服务端校验代码。
    /// </summary>
    private static string? NormalizeConfigJson(string? json, GameSchema schema)
    {
        if (schema.Params.Length == 0) return null;

        var raw = GameConfig.FromJson(json);
        var normalized = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

        foreach (var define in schema.Params)
        {
            if (string.IsNullOrWhiteSpace(define.Key)) continue;
            var value = raw.Get(define.Key, define.DefaultValue ?? string.Empty);

            switch (define.Type)
            {
                case GameParamTypes.Number:
                    var number = int.TryParse(value, out var parsed) ? parsed : int.TryParse(define.DefaultValue, out var def) ? def : 0;
                    var min = define.Min ?? int.MinValue;
                    var max = define.Max ?? int.MaxValue;
                    normalized[define.Key] = Math.Clamp(number, min, Math.Max(min, max)).ToString();
                    break;

                case GameParamTypes.Select:
                    var options = define.Options ?? [];
                    var allowed = options.Any(o => string.Equals(o.Value, value, StringComparison.OrdinalIgnoreCase));
                    normalized[define.Key] = allowed ? value : define.DefaultValue ?? (options.Length > 0 ? options[0].Value : string.Empty);
                    break;

                case GameParamTypes.Switch:
                    normalized[define.Key] = ParseSwitch(value, define.DefaultValue) ? "true" : "false";
                    break;

                default:
                    normalized[define.Key] = value.Length > 256 ? value[..256] : value;
                    break;
            }
        }

        return JsonSerializer.Serialize(normalized);
    }

    private static bool ParseSwitch(string? value, string? fallback)
    {
        var raw = string.IsNullOrWhiteSpace(value) ? fallback : value;
        return raw?.Trim().ToLowerInvariant() switch
        {
            "1" or "true" or "on" or "yes" => true,
            _ => false
        };
    }

    private async Task CheckCodeDuplicateAsync(string code, Guid? excludeId = null)
    {
        var exists = await (await _repository.GetQueryableAsync())
            .AnyAsync(x => x.Code == code && (excludeId == null || x.Id != excludeId.Value));

        if (exists) throw new UserFriendlyException($"游戏编码 “{code}” 已存在");
    }

    private static string ValidateName(string? name)
    {
        if (string.IsNullOrWhiteSpace(name)) throw new UserFriendlyException("游戏名称不能为空");
        var trimmed = name.Trim();
        return trimmed.Length > 128 ? trimmed[..128] : trimmed;
    }

    private static string NormalizeResult(string? result) => result?.Trim().ToLowerInvariant() switch
    {
        GameResults.Win => GameResults.Win,
        GameResults.Lose => GameResults.Lose,
        GameResults.Draw => GameResults.Draw,
        _ => GameResults.Complete
    };

    private static string Fallback(string? value, string fallback) =>
        string.IsNullOrWhiteSpace(value) ? fallback : value.Trim();

    private static string? TrimOrNull(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private GameDto MapToDto(GameDefinition entity)
    {
        var schema = SchemaOf(entity.Renderer);
        return new GameDto
        {
            Id = entity.Id,
            Code = entity.Code,
            Name = entity.Name,
            Icon = entity.Icon,
            Category = entity.Category,
            Renderer = entity.Renderer,
            RendererName = schema?.Name ?? entity.Renderer,
            HowToPlay = schema?.HowToPlay,
            ConfigJson = entity.ConfigJson,
            Description = entity.Description,
            Difficulty = entity.Difficulty,
            SortOrder = entity.SortOrder,
            IsEnabled = entity.IsEnabled,
            PlayCount = entity.PlayCount,
            BestScore = entity.BestScore,
            CreationTime = entity.CreationTime,
            LastModificationTime = entity.LastModificationTime
        };
    }
}
