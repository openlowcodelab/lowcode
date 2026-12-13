using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace H.MiniGame.DbMigrator.Migrations
{
    /// <inheritdoc />
    public partial class AddContraProgress : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "MiniGameContraProfiles",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    PlayerName = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    CurrentStageCode = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    UnlockedWeapons = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false),
                    BestScore = table.Column<int>(type: "int", nullable: false),
                    TotalRuns = table.Column<int>(type: "int", nullable: false),
                    CreationTime = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatorId = table.Column<Guid>(type: "uniqueidentifier", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MiniGameContraProfiles", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "MiniGameContraStageRecords",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    PlayerName = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    StageCode = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    Cleared = table.Column<bool>(type: "bit", nullable: false),
                    BestScore = table.Column<int>(type: "int", nullable: false),
                    BestTimeSeconds = table.Column<int>(type: "int", nullable: false),
                    BestKills = table.Column<int>(type: "int", nullable: false),
                    Runs = table.Column<int>(type: "int", nullable: false),
                    CreationTime = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatorId = table.Column<Guid>(type: "uniqueidentifier", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MiniGameContraStageRecords", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_MiniGameContraProfiles_PlayerName",
                table: "MiniGameContraProfiles",
                column: "PlayerName",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_MiniGameContraStageRecords_PlayerName_StageCode",
                table: "MiniGameContraStageRecords",
                columns: new[] { "PlayerName", "StageCode" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "MiniGameContraProfiles");

            migrationBuilder.DropTable(
                name: "MiniGameContraStageRecords");
        }
    }
}
