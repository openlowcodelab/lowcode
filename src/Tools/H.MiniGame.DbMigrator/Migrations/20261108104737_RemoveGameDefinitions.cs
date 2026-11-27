using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace H.MiniGame.DbMigrator.Migrations
{
    /// <inheritdoc />
    public partial class RemoveGameDefinitions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "MiniGameDefinitions");

            migrationBuilder.DropIndex(
                name: "IX_MiniGamePlayRecords_GameId",
                table: "MiniGamePlayRecords");

            migrationBuilder.DropColumn(
                name: "ConfigJson",
                table: "MiniGamePlayRecords");

            migrationBuilder.DropColumn(
                name: "GameId",
                table: "MiniGamePlayRecords");

            migrationBuilder.DropColumn(
                name: "Renderer",
                table: "MiniGamePlayRecords");

            migrationBuilder.AddColumn<string>(
                name: "Difficulty",
                table: "MiniGamePlayRecords",
                type: "nvarchar(32)",
                maxLength: 32,
                nullable: false,
                defaultValue: "中等");

            // 旧版本把难度埋在 Detail 文本前缀「难度：X · ...」里，回填到独立列
            migrationBuilder.Sql(
                "UPDATE [MiniGamePlayRecords] SET [Difficulty] = CASE " +
                "WHEN [Detail] LIKE N'难度：简单%' THEN N'简单' " +
                "WHEN [Detail] LIKE N'难度：挑战%' THEN N'挑战' " +
                "ELSE N'中等' END;");

            migrationBuilder.CreateIndex(
                name: "IX_MiniGamePlayRecords_GameCode",
                table: "MiniGamePlayRecords",
                column: "GameCode");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_MiniGamePlayRecords_GameCode",
                table: "MiniGamePlayRecords");

            migrationBuilder.DropColumn(
                name: "Difficulty",
                table: "MiniGamePlayRecords");

            migrationBuilder.AddColumn<string>(
                name: "ConfigJson",
                table: "MiniGamePlayRecords",
                type: "nvarchar(4000)",
                maxLength: 4000,
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "GameId",
                table: "MiniGamePlayRecords",
                type: "uniqueidentifier",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"));

            migrationBuilder.AddColumn<string>(
                name: "Renderer",
                table: "MiniGamePlayRecords",
                type: "nvarchar(64)",
                maxLength: 64,
                nullable: false,
                defaultValue: "");

            migrationBuilder.CreateTable(
                name: "MiniGameDefinitions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    BestScore = table.Column<int>(type: "int", nullable: false),
                    Category = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    Code = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    ConfigJson = table.Column<string>(type: "nvarchar(4000)", maxLength: 4000, nullable: true),
                    CreationTime = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatorId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Description = table.Column<string>(type: "nvarchar(512)", maxLength: 512, nullable: true),
                    Difficulty = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    Icon = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    IsEnabled = table.Column<bool>(type: "bit", nullable: false),
                    LastModificationTime = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastModifierId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Name = table.Column<string>(type: "nvarchar(128)", maxLength: 128, nullable: false),
                    PlayCount = table.Column<int>(type: "int", nullable: false),
                    Renderer = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    SortOrder = table.Column<int>(type: "int", nullable: false),
                    TenantId = table.Column<Guid>(type: "uniqueidentifier", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MiniGameDefinitions", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_MiniGamePlayRecords_GameId",
                table: "MiniGamePlayRecords",
                column: "GameId");

            migrationBuilder.CreateIndex(
                name: "IX_MiniGameDefinitions_Code",
                table: "MiniGameDefinitions",
                column: "Code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_MiniGameDefinitions_IsEnabled",
                table: "MiniGameDefinitions",
                column: "IsEnabled");

            migrationBuilder.CreateIndex(
                name: "IX_MiniGameDefinitions_Renderer",
                table: "MiniGameDefinitions",
                column: "Renderer");
        }
    }
}
