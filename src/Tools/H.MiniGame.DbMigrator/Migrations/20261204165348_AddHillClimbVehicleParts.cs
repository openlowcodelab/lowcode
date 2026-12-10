using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace H.MiniGame.DbMigrator.Migrations
{
    /// <inheritdoc />
    public partial class AddHillClimbVehicleParts : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "MiniGameHillClimbVehicleParts",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    PlayerName = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    VehicleCode = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    EngineLevel = table.Column<int>(type: "int", nullable: false),
                    SuspensionLevel = table.Column<int>(type: "int", nullable: false),
                    DrivetrainLevel = table.Column<int>(type: "int", nullable: false),
                    TiresLevel = table.Column<int>(type: "int", nullable: false),
                    FuelLevel = table.Column<int>(type: "int", nullable: false),
                    NitroLevel = table.Column<int>(type: "int", nullable: false),
                    CreationTime = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatorId = table.Column<Guid>(type: "uniqueidentifier", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MiniGameHillClimbVehicleParts", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_MiniGameHillClimbVehicleParts_PlayerName_VehicleCode",
                table: "MiniGameHillClimbVehicleParts",
                columns: new[] { "PlayerName", "VehicleCode" },
                unique: true);

            // 原有配件等级整体归到玩家当前车型
            migrationBuilder.Sql("""
                INSERT INTO MiniGameHillClimbVehicleParts
                    (Id, TenantId, PlayerName, VehicleCode, EngineLevel, SuspensionLevel, DrivetrainLevel, TiresLevel, FuelLevel, NitroLevel, CreationTime, CreatorId)
                SELECT NEWID(), p.TenantId, p.PlayerName, p.VehicleCode,
                       p.EngineLevel, p.SuspensionLevel, p.DrivetrainLevel, p.TiresLevel, p.FuelLevel, p.NitroLevel,
                       p.CreationTime, p.CreatorId
                FROM MiniGameHillClimbProfiles p
                WHERE p.VehicleCode <> ''
                  AND p.EngineLevel + p.SuspensionLevel + p.DrivetrainLevel + p.TiresLevel + p.FuelLevel + p.NitroLevel > 0
                  AND NOT EXISTS (SELECT 1 FROM MiniGameHillClimbVehicleParts v
                                  WHERE v.PlayerName = p.PlayerName AND v.VehicleCode = p.VehicleCode);
                """);

            migrationBuilder.DropColumn(
                name: "DrivetrainLevel",
                table: "MiniGameHillClimbProfiles");

            migrationBuilder.DropColumn(
                name: "EngineLevel",
                table: "MiniGameHillClimbProfiles");

            migrationBuilder.DropColumn(
                name: "FuelLevel",
                table: "MiniGameHillClimbProfiles");

            migrationBuilder.DropColumn(
                name: "NitroLevel",
                table: "MiniGameHillClimbProfiles");

            migrationBuilder.DropColumn(
                name: "SuspensionLevel",
                table: "MiniGameHillClimbProfiles");

            migrationBuilder.DropColumn(
                name: "TiresLevel",
                table: "MiniGameHillClimbProfiles");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "DrivetrainLevel",
                table: "MiniGameHillClimbProfiles",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "EngineLevel",
                table: "MiniGameHillClimbProfiles",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "FuelLevel",
                table: "MiniGameHillClimbProfiles",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "NitroLevel",
                table: "MiniGameHillClimbProfiles",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "SuspensionLevel",
                table: "MiniGameHillClimbProfiles",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "TiresLevel",
                table: "MiniGameHillClimbProfiles",
                type: "int",
                nullable: false,
                defaultValue: 0);

            // 只还原当前车型的等级，其余车型的升级会丢
            migrationBuilder.Sql("""
                UPDATE p SET p.EngineLevel = v.EngineLevel,
                             p.SuspensionLevel = v.SuspensionLevel,
                             p.DrivetrainLevel = v.DrivetrainLevel,
                             p.TiresLevel = v.TiresLevel,
                             p.FuelLevel = v.FuelLevel,
                             p.NitroLevel = v.NitroLevel
                FROM MiniGameHillClimbProfiles p
                JOIN MiniGameHillClimbVehicleParts v
                  ON v.PlayerName = p.PlayerName AND v.VehicleCode = p.VehicleCode;
                """);

            migrationBuilder.DropTable(
                name: "MiniGameHillClimbVehicleParts");
        }
    }
}
