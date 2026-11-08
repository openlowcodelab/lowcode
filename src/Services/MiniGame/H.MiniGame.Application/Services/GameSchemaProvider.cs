using H.MiniGame.Application.Contracts;
using Volo.Abp;
using Volo.Abp.DependencyInjection;

namespace H.MiniGame.Application;

/// <summary>
/// 玩法元数据提供者。
/// 默认读取契约程序集内嵌的 Meta/game-schemas.json；部署后若在内容根目录放了
/// mini-game/game-schemas.json，则优先使用该文件——调整玩法、参数和默认值无需重新编译。
/// </summary>
public sealed class GameSchemaProvider : ITransientDependency
{
    public const string OverrideFileName = "mini-game/game-schemas.json";

    public GameSchemaSetDto GetSchemas()
    {
        foreach (var root in new[] { Directory.GetCurrentDirectory(), AppContext.BaseDirectory }.Distinct())
        {
            var path = Path.Combine(root, "mini-game", "game-schemas.json");
            if (!File.Exists(path)) continue;

            try
            {
                return new GameSchemaSetDto
                {
                    Schemas = GameSchemaCatalog.Parse(File.ReadAllText(path)).ToArray(),
                    Source = "file",
                    SourcePath = path
                };
            }
            catch (Exception ex)
            {
                throw new UserFriendlyException($"玩法元数据文件解析失败（{path}）：{ex.Message}");
            }
        }

        return new GameSchemaSetDto
        {
            Schemas = GameSchemaCatalog.All.ToArray(),
            Source = "embedded",
            SourcePath = GameSchemaCatalog.ResourceName
        };
    }
}
