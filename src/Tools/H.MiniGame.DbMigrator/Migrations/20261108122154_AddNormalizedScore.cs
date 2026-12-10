using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace H.MiniGame.DbMigrator.Migrations
{
    /// <inheritdoc />
    public partial class AddNormalizedScore : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "NormalizedScore",
                table: "MiniGamePlayRecords",
                type: "int",
                nullable: false,
                defaultValue: 0);

            // 归一曲线在客户端组件里，服务端无法精确回填；旧记录数量极少，按原始分近似，之后会被新成绩覆盖
            migrationBuilder.Sql("UPDATE [MiniGamePlayRecords] SET [NormalizedScore] = CASE WHEN [Score] > 1000 THEN 1000 ELSE [Score] END;");

            migrationBuilder.CreateIndex(
                name: "IX_MiniGamePlayRecords_NormalizedScore",
                table: "MiniGamePlayRecords",
                column: "NormalizedScore");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_MiniGamePlayRecords_NormalizedScore",
                table: "MiniGamePlayRecords");

            migrationBuilder.DropColumn(
                name: "NormalizedScore",
                table: "MiniGamePlayRecords");
        }
    }
}
