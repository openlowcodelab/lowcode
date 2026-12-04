using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace H.MiniGame.DbMigrator.Migrations
{
    /// <inheritdoc />
    public partial class AddHillClimbProgress : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "MiniGameHillClimbMapRecords",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    PlayerName = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    MapCode = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    BestMeters = table.Column<int>(type: "int", nullable: false),
                    Cleared = table.Column<bool>(type: "bit", nullable: false),
                    Runs = table.Column<int>(type: "int", nullable: false),
                    CreationTime = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatorId = table.Column<Guid>(type: "uniqueidentifier", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MiniGameHillClimbMapRecords", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "MiniGameHillClimbProfiles",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    PlayerName = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    Coins = table.Column<int>(type: "int", nullable: false),
                    VehicleCode = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    UnlockedVehicles = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false),
                    EngineLevel = table.Column<int>(type: "int", nullable: false),
                    SuspensionLevel = table.Column<int>(type: "int", nullable: false),
                    DrivetrainLevel = table.Column<int>(type: "int", nullable: false),
                    TiresLevel = table.Column<int>(type: "int", nullable: false),
                    NitroLevel = table.Column<int>(type: "int", nullable: false),
                    TotalRuns = table.Column<int>(type: "int", nullable: false),
                    CreationTime = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatorId = table.Column<Guid>(type: "uniqueidentifier", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MiniGameHillClimbProfiles", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_MiniGameHillClimbMapRecords_PlayerName_MapCode",
                table: "MiniGameHillClimbMapRecords",
                columns: new[] { "PlayerName", "MapCode" });

            migrationBuilder.CreateIndex(
                name: "IX_MiniGameHillClimbProfiles_PlayerName",
                table: "MiniGameHillClimbProfiles",
                column: "PlayerName");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "MiniGameHillClimbMapRecords");

            migrationBuilder.DropTable(
                name: "MiniGameHillClimbProfiles");
        }
    }
}
