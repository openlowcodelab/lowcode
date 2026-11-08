using System.Reflection;
using System.Text.Json;

namespace H.MiniGame.Application.Contracts;

/// <summary>
/// 玩法元数据目录。元数据以 JSON 资源嵌入契约程序集，因此服务端和 WASM 客户端
/// 拿到的是同一份声明式定义，不会出现两套默认值。
/// 服务端还允许用部署目录里的 mini-game/game-schemas.json 覆盖（见 GameSchemaProvider）。
/// </summary>
public static class GameSchemaCatalog
{
    public const string ResourceName = "H.MiniGame.Application.Contracts.meta.game-schemas.json";

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNameCaseInsensitive = true,
        ReadCommentHandling = JsonCommentHandling.Skip,
        AllowTrailingCommas = true
    };

    private static readonly Lazy<GameSchema[]> BuiltIns = new(LoadEmbedded);

    /// <summary>全部内置玩法元数据（按 sortOrder）</summary>
    public static IReadOnlyList<GameSchema> All => BuiltIns.Value;

    /// <summary>按渲染器标识或编码查找</summary>
    public static GameSchema? Find(string? key)
    {
        if (string.IsNullOrWhiteSpace(key)) return null;
        return All.FirstOrDefault(x =>
            string.Equals(x.Renderer, key, StringComparison.OrdinalIgnoreCase)
            || string.Equals(x.Code, key, StringComparison.OrdinalIgnoreCase));
    }

    public static bool IsKnownRenderer(string? key) => Find(key) is not null;

    /// <summary>取默认展示名，未知渲染器原样返回</summary>
    public static string GetName(string? renderer) => Find(renderer)?.Name ?? renderer ?? "未知玩法";

    /// <summary>解析一份外部元数据 JSON（用于部署时热覆盖）</summary>
    public static IReadOnlyList<GameSchema> Parse(string json)
    {
        var schemas = JsonSerializer.Deserialize<GameSchema[]>(json, JsonOptions)
                      ?? throw new InvalidOperationException("玩法元数据 JSON 解析结果为空");

        var invalid = schemas.FirstOrDefault(x => string.IsNullOrWhiteSpace(x.Renderer)
                                                 || string.IsNullOrWhiteSpace(x.Code));
        if (invalid is not null)
        {
            throw new InvalidOperationException($"玩法元数据存在缺少 code / renderer 的条目：{invalid.Name}");
        }

        if (schemas.Select(x => x.Code).Distinct(StringComparer.OrdinalIgnoreCase).Count() != schemas.Length)
        {
            throw new InvalidOperationException("玩法元数据存在重复的 code");
        }

        return schemas.OrderBy(x => x.SortOrder).ToArray();
    }

    public static string ToJson(IEnumerable<GameSchema> schemas) =>
        JsonSerializer.Serialize(schemas, new JsonSerializerOptions(JsonOptions) { WriteIndented = true });

    private static GameSchema[] LoadEmbedded()
    {
        var assembly = typeof(GameSchemaCatalog).Assembly;
        using var stream = assembly.GetManifestResourceStream(ResourceName)
                           ?? throw new InvalidOperationException($"找不到内嵌玩法元数据资源：{ResourceName}");
        using var reader = new StreamReader(stream);
        return Parse(reader.ReadToEnd()).ToArray();
    }
}
