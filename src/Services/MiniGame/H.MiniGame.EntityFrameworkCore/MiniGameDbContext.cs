using Microsoft.EntityFrameworkCore;
using Volo.Abp.Data;
using Volo.Abp.EntityFrameworkCore;

namespace H.MiniGame.EntityFrameworkCore;

/// <summary>小游戏数据库上下文：游戏目录 + 游玩记录</summary>
[ConnectionStringName("MiniGameDb")]
public class MiniGameDbContext : AbpDbContext<MiniGameDbContext>
{
    public DbSet<GameDefinition> Games { get; set; } = null!;

    public DbSet<GamePlayRecord> PlayRecords { get; set; } = null!;

    public MiniGameDbContext(DbContextOptions<MiniGameDbContext> options) : base(options)
    {
    }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<GameDefinition>(b =>
        {
            b.ToTable("MiniGameDefinitions");
            b.HasKey(x => x.Id);
            b.Property(x => x.Code).IsRequired().HasMaxLength(64);
            b.Property(x => x.Name).IsRequired().HasMaxLength(128);
            b.Property(x => x.Icon).HasMaxLength(32);
            b.Property(x => x.Category).HasMaxLength(64);
            b.Property(x => x.Renderer).IsRequired().HasMaxLength(64);
            b.Property(x => x.ConfigJson).HasMaxLength(4000);
            b.Property(x => x.Description).HasMaxLength(512);
            b.Property(x => x.Difficulty).HasMaxLength(32);
            b.HasIndex(x => x.Code).IsUnique();
            b.HasIndex(x => x.IsEnabled);
            b.HasIndex(x => x.Renderer);
        });

        modelBuilder.Entity<GamePlayRecord>(b =>
        {
            b.ToTable("MiniGamePlayRecords");
            b.HasKey(x => x.Id);
            b.Property(x => x.GameCode).IsRequired().HasMaxLength(64);
            b.Property(x => x.GameName).IsRequired().HasMaxLength(128);
            b.Property(x => x.Renderer).IsRequired().HasMaxLength(64);
            b.Property(x => x.PlayerName).IsRequired().HasMaxLength(64);
            b.Property(x => x.Result).IsRequired().HasMaxLength(32);
            b.Property(x => x.Detail).HasMaxLength(512);
            b.Property(x => x.ConfigJson).HasMaxLength(4000);
            b.HasIndex(x => x.GameId);
            b.HasIndex(x => x.PlayerName);
            b.HasIndex(x => x.CreationTime);
            b.HasIndex(x => x.Score);
        });
    }
}
