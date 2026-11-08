using H.MiniGame.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
using Microsoft.Extensions.Configuration;

namespace H.MiniGame.DbMigrator;

/// <summary>
/// 执行 dotnet ef migrations [command] [arguments] 命令时使用
/// </summary>
public class MiniGameDbContextFactory : IDesignTimeDbContextFactory<MiniGameDbContext>
{
    public MiniGameDbContext CreateDbContext(string[] args)
    {
        var cwd = Directory.GetCurrentDirectory();
        var basePath = File.Exists(Path.Combine(cwd, "appsettings.json")) ? cwd : AppContext.BaseDirectory;

        var configurationBuilder = new ConfigurationBuilder()
            .SetBasePath(basePath)
            .AddJsonFile("appsettings.json", optional: false);
        var configuration = configurationBuilder.Build();

        // 指定迁移文件生成到当前程序集（DbMigrator），而不是主项目中
        string connectionString = configuration.GetConnectionString("MiniGameDb")!;
        var optionsBuilder = new DbContextOptionsBuilder<MiniGameDbContext>()
            .UseSqlServer(connectionString, b => b.MigrationsAssembly(typeof(Program).Namespace));

        return new MiniGameDbContext(optionsBuilder.Options);
    }
}
