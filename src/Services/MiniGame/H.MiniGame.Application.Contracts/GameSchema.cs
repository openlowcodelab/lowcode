using System.Text.Json;
using System.Text.Json.Serialization;

namespace H.MiniGame.Application.Contracts;

/// <summary>
/// 低代码元数据：一个可玩「渲染器」的全部声明式描述。
/// 元数据来自 <c>Meta/game-schemas.json</c>，服务端用它做种子数据与参数校验，
/// 客户端用它生成「玩法参数」动态表单并决定游玩页渲染哪个组件。
/// 调整玩法名称、默认参数或新增游戏条目只需改这份 JSON，不需要改业务代码。
/// </summary>
public sealed class GameSchema
{
    [JsonPropertyName("code")]
    public string Code { get; set; } = string.Empty;

    /// <summary>渲染器标识；游玩页通过注册表把它解析成 Blazor 组件类型</summary>
    [JsonPropertyName("renderer")]
    public string Renderer { get; set; } = string.Empty;

    [JsonPropertyName("name")]
    public string Name { get; set; } = string.Empty;

    [JsonPropertyName("icon")]
    public string Icon { get; set; } = "🎮";

    [JsonPropertyName("category")]
    public string Category { get; set; } = "休闲";

    [JsonPropertyName("difficulty")]
    public string Difficulty { get; set; } = "简单";

    [JsonPropertyName("description")]
    public string? Description { get; set; }

    [JsonPropertyName("howToPlay")]
    public string? HowToPlay { get; set; }

    [JsonPropertyName("sortOrder")]
    public int SortOrder { get; set; } = 100;

    /// <summary>参数定义：管理页按这份清单自动生成表单（低代码）</summary>
    [JsonPropertyName("params")]
    public GameParamDefine[] Params { get; set; } = [];

    /// <summary>可选：覆盖由 params.default 推导出的默认值</summary>
    [JsonPropertyName("config")]
    public Dictionary<string, string>? Config { get; set; }

    /// <summary>由元数据推导出的默认配置</summary>
    [JsonIgnore]
    public GameConfig Defaults
    {
        get
        {
            var values = Params
                .Where(x => !string.IsNullOrWhiteSpace(x.Key))
                .ToDictionary(x => x.Key, x => x.DefaultValue ?? string.Empty, StringComparer.OrdinalIgnoreCase);

            if (Config is not null)
            {
                foreach (var (key, value) in Config) values[key] = value;
            }

            return new GameConfig(values);
        }
    }
}

/// <summary>一个可配置参数的表单定义</summary>
public sealed class GameParamDefine
{
    [JsonPropertyName("key")]
    public string Key { get; set; } = string.Empty;

    [JsonPropertyName("label")]
    public string Label { get; set; } = string.Empty;

    /// <summary>number / select / text / switch</summary>
    [JsonPropertyName("type")]
    public string Type { get; set; } = GameParamTypes.Number;

    [JsonPropertyName("default")]
    public string? DefaultValue { get; set; }

    [JsonPropertyName("min")]
    public int? Min { get; set; }

    [JsonPropertyName("max")]
    public int? Max { get; set; }

    [JsonPropertyName("options")]
    public GameParamOption[]? Options { get; set; }

    [JsonPropertyName("tip")]
    public string? Tip { get; set; }

    [JsonPropertyName("group")]
    public string? Group { get; set; }
}

public sealed class GameParamOption
{
    [JsonPropertyName("value")]
    public string Value { get; set; } = string.Empty;

    [JsonPropertyName("label")]
    public string Label { get; set; } = string.Empty;
}

public static class GameParamTypes
{
    public const string Number = "number";
    public const string Select = "select";
    public const string Text = "text";
    public const string Switch = "switch";
}

/// <summary>
/// 游戏运行参数（键 → 字符串值）。元数据里的默认值 + 数据库里的人工覆盖合并后传给游戏组件。
/// 使用字符串是为了让任意新增参数都能透传，组件侧用强类型读取器取值。
/// </summary>
public sealed class GameConfig
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        WriteIndented = false
    };

    public Dictionary<string, string> Values { get; set; } = new(StringComparer.OrdinalIgnoreCase);

    public GameConfig()
    {
    }

    public GameConfig(Dictionary<string, string> values)
    {
        Values = new Dictionary<string, string>(values, StringComparer.OrdinalIgnoreCase);
    }

    public string Get(string key, string fallback = "")
    {
        if (Values.TryGetValue(key, out var value)) return value;
        var found = Values.FirstOrDefault(x => string.Equals(x.Key, key, StringComparison.OrdinalIgnoreCase));
        return string.IsNullOrEmpty(found.Key) ? fallback : found.Value;
    }

    public int GetInt(string key, int fallback) =>
        int.TryParse(Get(key), out var value) ? value : fallback;

    public int GetInt(string key, int fallback, int min, int max) =>
        Math.Clamp(GetInt(key, fallback), min, max);

    public bool GetBool(string key, bool fallback)
    {
        var raw = Get(key);
        if (string.IsNullOrWhiteSpace(raw)) return fallback;
        return raw.Trim() switch
        {
            "1" or "true" or "True" or "on" or "yes" => true,
            "0" or "false" or "False" or "off" or "no" => false,
            _ => bool.TryParse(raw, out var parsed) ? parsed : fallback
        };
    }

    public void Set(string key, string? value)
    {
        if (value is null) Values.Remove(key);
        else Values[key] = value;
    }

    /// <summary>把 schema 默认值与数据库覆盖值合并成最终运行参数</summary>
    public static GameConfig Merge(GameSchema? schema, GameConfig? overrides)
    {
        var result = schema is null ? new GameConfig() : schema.Defaults;
        if (overrides is not null)
        {
            foreach (var (key, value) in overrides.Values) result.Values[key] = value;
        }
        return result;
    }

    public string ToJson() => JsonSerializer.Serialize(Values, JsonOptions);

    public static GameConfig FromJson(string? json)
    {
        var result = new GameConfig();
        if (string.IsNullOrWhiteSpace(json)) return result;

        try
        {
            using var document = JsonDocument.Parse(json);
            if (document.RootElement.ValueKind != JsonValueKind.Object) return result;

            foreach (var property in document.RootElement.EnumerateObject())
            {
                // 元数据参数统一以字符串保存，但允许外部把数字 / 布尔写成 JSON 原生类型
                result.Values[property.Name] = property.Value.ValueKind switch
                {
                    JsonValueKind.String => property.Value.GetString() ?? string.Empty,
                    JsonValueKind.Null or JsonValueKind.Undefined => string.Empty,
                    JsonValueKind.True => "true",
                    JsonValueKind.False => "false",
                    _ => property.Value.GetRawText()
                };
            }
        }
        catch (JsonException)
        {
            // 非法 JSON 当作空配置，后续会用元数据默认值补齐
        }

        return result;
    }
}

/// <summary>一局游戏的结算结果，由各游戏组件上报给游玩页</summary>
public sealed class GameOutcome
{
    public int Score { get; set; }

    /// <summary>win / lose / draw / complete</summary>
    public string Result { get; set; } = GameResults.Complete;

    /// <summary>补充说明，如「消除 3 行」「用了 7 次」</summary>
    public string? Detail { get; set; }

    public int DurationSeconds { get; set; }
}

public static class GameResults
{
    public const string Win = "win";
    public const string Lose = "lose";
    public const string Draw = "draw";
    public const string Complete = "complete";

    public static string GetDisplayName(string? result) => result switch
    {
        Win => "获胜",
        Lose => "失败",
        Draw => "平局",
        _ => "完成"
    };

    public static string GetCssClass(string? result) => result switch
    {
        Win => "mg-tag-green",
        Lose => "mg-tag-orange",
        Draw => "mg-tag-purple",
        _ => "mg-tag-blue"
    };
}
