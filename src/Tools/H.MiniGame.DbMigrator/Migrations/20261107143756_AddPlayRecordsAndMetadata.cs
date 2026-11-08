using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace H.MiniGame.DbMigrator.Migrations
{
    /// <inheritdoc />
    public partial class AddPlayRecordsAndMetadata : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ConfigJson",
                table: "MiniGameDefinitions",
                type: "nvarchar(4000)",
                maxLength: 4000,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Renderer",
                table: "MiniGameDefinitions",
                type: "nvarchar(64)",
                maxLength: 64,
                nullable: false,
                defaultValue: "");

            // 旧版本的 GameKind 枚举 -> 元数据里的 renderer 标识。
            // 必须在删除 Kind 之前回填，否则已有游戏条目会变成空渲染器而无法游玩。
            migrationBuilder.Sql(@"
UPDATE [MiniGameDefinitions]
SET [Renderer] = CASE [Kind]
    WHEN 1 THEN 'guessNumber'
    WHEN 2 THEN 'snake'
    WHEN 3 THEN 'game2048'
    WHEN 4 THEN 'memory'
    WHEN 5 THEN 'ticTacToe'
    ELSE 'guessNumber'
END
WHERE [Renderer] = '';");

            migrationBuilder.DropColumn(
                name: "Kind",
                table: "MiniGameDefinitions");

            migrationBuilder.CreateTable(
                name: "MiniGamePlayRecords",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    GameId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    GameCode = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    GameName = table.Column<string>(type: "nvarchar(128)", maxLength: 128, nullable: false),
                    Renderer = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    PlayerName = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    Score = table.Column<int>(type: "int", nullable: false),
                    Result = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    DurationSeconds = table.Column<int>(type: "int", nullable: false),
                    Detail = table.Column<string>(type: "nvarchar(512)", maxLength: 512, nullable: true),
                    ConfigJson = table.Column<string>(type: "nvarchar(4000)", maxLength: 4000, nullable: true),
                    CreationTime = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatorId = table.Column<Guid>(type: "uniqueidentifier", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MiniGamePlayRecords", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_MiniGameDefinitions_Renderer",
                table: "MiniGameDefinitions",
                column: "Renderer");

            migrationBuilder.CreateIndex(
                name: "IX_MiniGamePlayRecords_CreationTime",
                table: "MiniGamePlayRecords",
                column: "CreationTime");

            migrationBuilder.CreateIndex(
                name: "IX_MiniGamePlayRecords_GameId",
                table: "MiniGamePlayRecords",
                column: "GameId");

            migrationBuilder.CreateIndex(
                name: "IX_MiniGamePlayRecords_PlayerName",
                table: "MiniGamePlayRecords",
                column: "PlayerName");

            migrationBuilder.CreateIndex(
                name: "IX_MiniGamePlayRecords_Score",
                table: "MiniGamePlayRecords",
                column: "Score");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "MiniGamePlayRecords");

            migrationBuilder.DropIndex(
                name: "IX_MiniGameDefinitions_Renderer",
                table: "MiniGameDefinitions");

            migrationBuilder.AddColumn<int>(
                name: "Kind",
                table: "MiniGameDefinitions",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.Sql(@"
UPDATE [MiniGameDefinitions]
SET [Kind] = CASE [Renderer]
    WHEN 'guessNumber' THEN 1
    WHEN 'snake' THEN 2
    WHEN 'game2048' THEN 3
    WHEN 'memory' THEN 4
    WHEN 'ticTacToe' THEN 5
    ELSE 1
END;");

            migrationBuilder.DropColumn(
                name: "Renderer",
                table: "MiniGameDefinitions");

            migrationBuilder.DropColumn(
                name: "ConfigJson",
                table: "MiniGameDefinitions");
        }
    }
}
