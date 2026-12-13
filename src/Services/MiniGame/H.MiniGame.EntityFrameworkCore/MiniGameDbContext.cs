using Microsoft.EntityFrameworkCore;
using Volo.Abp.Data;
using Volo.Abp.EntityFrameworkCore;

namespace H.MiniGame.EntityFrameworkCore;

/// <summary>小游戏数据库上下文：只存游玩记录，游戏目录在客户端硬编码</summary>
[ConnectionStringName("MiniGameDb")]
public class MiniGameDbContext : AbpDbContext<MiniGameDbContext>
{
    public DbSet<GamePlayRecord> PlayRecords { get; set; } = null!;

    public DbSet<HillClimbProfile> HillClimbProfiles { get; set; } = null!;

    public DbSet<HillClimbMapRecord> HillClimbMapRecords { get; set; } = null!;

    public DbSet<HillClimbVehiclePart> HillClimbVehicleParts { get; set; } = null!;

    public DbSet<ContraProfile> ContraProfiles { get; set; } = null!;

    public DbSet<ContraStageRecord> ContraStageRecords { get; set; } = null!;

    public MiniGameDbContext(DbContextOptions<MiniGameDbContext> options) : base(options)
    {
    }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<GamePlayRecord>(b =>
        {
            b.ToTable("MiniGamePlayRecords");
            b.HasKey(x => x.Id);
            b.Property(x => x.GameCode).IsRequired().HasMaxLength(64);
            b.Property(x => x.GameName).IsRequired().HasMaxLength(128);
            b.Property(x => x.PlayerName).IsRequired().HasMaxLength(64);
            b.Property(x => x.Result).IsRequired().HasMaxLength(32);
            b.Property(x => x.Difficulty).IsRequired().HasMaxLength(32);
            b.Property(x => x.Detail).HasMaxLength(512);
            b.HasIndex(x => x.GameCode);
            b.HasIndex(x => x.PlayerName);
            b.HasIndex(x => x.CreationTime);
            b.HasIndex(x => x.Score);
            b.HasIndex(x => x.NormalizedScore);
        });

        modelBuilder.Entity<HillClimbProfile>(b =>
        {
            b.ToTable("MiniGameHillClimbProfiles");
            b.HasKey(x => x.Id);
            b.Property(x => x.PlayerName).IsRequired().HasMaxLength(64);
            b.Property(x => x.VehicleCode).IsRequired().HasMaxLength(32);
            b.Property(x => x.UnlockedVehicles).IsRequired().HasMaxLength(256);
            b.HasIndex(x => x.PlayerName);
        });

        modelBuilder.Entity<HillClimbMapRecord>(b =>
        {
            b.ToTable("MiniGameHillClimbMapRecords");
            b.HasKey(x => x.Id);
            b.Property(x => x.PlayerName).IsRequired().HasMaxLength(64);
            b.Property(x => x.MapCode).IsRequired().HasMaxLength(32);
            b.HasIndex(x => new { x.PlayerName, x.MapCode });
        });

        modelBuilder.Entity<HillClimbVehiclePart>(b =>
        {
            b.ToTable("MiniGameHillClimbVehicleParts");
            b.HasKey(x => x.Id);
            b.Property(x => x.PlayerName).IsRequired().HasMaxLength(64);
            b.Property(x => x.VehicleCode).IsRequired().HasMaxLength(32);
            b.HasIndex(x => new { x.PlayerName, x.VehicleCode }).IsUnique();
        });

        modelBuilder.Entity<ContraProfile>(b =>
        {
            b.ToTable("MiniGameContraProfiles");
            b.HasKey(x => x.Id);
            b.Property(x => x.PlayerName).IsRequired().HasMaxLength(64);
            b.Property(x => x.CurrentStageCode).IsRequired().HasMaxLength(32);
            b.Property(x => x.UnlockedWeapons).IsRequired().HasMaxLength(256);
            b.HasIndex(x => x.PlayerName).IsUnique();
        });

        modelBuilder.Entity<ContraStageRecord>(b =>
        {
            b.ToTable("MiniGameContraStageRecords");
            b.HasKey(x => x.Id);
            b.Property(x => x.PlayerName).IsRequired().HasMaxLength(64);
            b.Property(x => x.StageCode).IsRequired().HasMaxLength(32);
            b.HasIndex(x => new { x.PlayerName, x.StageCode }).IsUnique();
        });
    }
}