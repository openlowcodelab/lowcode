using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace H.MiniGame.DbMigrator.Migrations
{
    /// <inheritdoc />
    public partial class AddHillClimbFuel : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "FuelLevel",
                table: "MiniGameHillClimbProfiles",
                type: "int",
                nullable: false,
                defaultValue: 0);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "FuelLevel",
                table: "MiniGameHillClimbProfiles");
        }
    }
}
