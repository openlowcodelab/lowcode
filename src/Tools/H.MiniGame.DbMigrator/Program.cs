using H.MiniGame.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

namespace H.MiniGame.DbMigrator;

public class Program
{
    public static async Task Main(string[] args)
    {
        var host = CreateHostBuilder(args).Build();

        using (var scope = host.Services.CreateScope())
        {
            var services = scope.ServiceProvider;

            try
            {
                var dbContext = services.GetRequiredService<MiniGameDbContext>();

                Console.WriteLine("开始执行小游戏数据库迁移...");
                await dbContext.Database.MigrateAsync();
                Console.WriteLine("数据库迁移完成");
            }
            catch (Exception ex)
            {
                Console.WriteLine($"数据库迁移失败: {ex.Message}");
                Console.WriteLine(ex.StackTrace);
            }
        }

        Console.WriteLine("按任意键退出...");
        if (!Console.IsInputRedirected) Console.ReadKey();
    }

    static IHostBuilder CreateHostBuilder(string[] args) =>
        Host.CreateDefaultBuilder(args)
            .ConfigureAppConfiguration((context, config) =>
            {
                // dotnet run --project 从解决方案根目录发起时，工作目录并不是项目目录，
                // 因此回退到输出目录（appsettings.json 已配置 CopyToOutputDirectory）
                var cwd = Directory.GetCurrentDirectory();
                var basePath = File.Exists(Path.Combine(cwd, "appsettings.json"))
                    ? cwd
                    : AppContext.BaseDirectory;
                config.SetBasePath(basePath);
                config.AddJsonFile("appsettings.json", optional: false, reloadOnChange: true);
            })
            .ConfigureServices((hostContext, services) =>
            {
                var configuration = hostContext.Configuration;
                var connectionString = configuration.GetConnectionString("MiniGameDb");

                services.AddDbContext<MiniGameDbContext>(options =>
                    options.UseSqlServer(connectionString, b => b.MigrationsAssembly(typeof(Program).Namespace)));
            });
}
