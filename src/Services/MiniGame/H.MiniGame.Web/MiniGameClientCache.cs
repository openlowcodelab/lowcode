using H.MiniGame.Application.Contracts;

namespace H.MiniGame.Web;

/// <summary>
/// 客户端元数据缓存：多个页面共用一份玩法声明，避免每次切换页面都请求后端。
/// 元数据是公共数据，缓存为静态字段是安全的；「同步元数据」后会主动失效。
/// </summary>
public static class MiniGameClientCache
{
    private static GameSchemaSetDto? _schemas;

    public static async Task<GameSchemaSetDto> GetSchemasAsync(IMiniGameAppService service)
    {
        if (_schemas is not null) return _schemas;

        try
        {
            var result = await service.GetSchemasAsync();
            _schemas = result.Success && result.Data is { Schemas.Length: > 0 }
                ? result.Data
                : new GameSchemaSetDto { Schemas = GameSchemaCatalog.All.ToArray() };
        }
        catch
        {
            // 后端暂不可用（例如未建库）时退回程序集内嵌的元数据，页面仍可正常渲染
            _schemas = new GameSchemaSetDto { Schemas = GameSchemaCatalog.All.ToArray() };
        }

        return _schemas;
    }

    public static void Invalidate() => _schemas = null;

    public static GameSchema? Find(GameSchemaSetDto set, string? renderer) =>
        set.Schemas.FirstOrDefault(x =>
            string.Equals(x.Renderer, renderer, StringComparison.OrdinalIgnoreCase)
            || string.Equals(x.Code, renderer, StringComparison.OrdinalIgnoreCase));
}
