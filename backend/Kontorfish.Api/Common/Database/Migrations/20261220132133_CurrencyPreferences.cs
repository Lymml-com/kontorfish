using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Kontorfish.Api.Common.Database.Migrations;

/// <inheritdoc />
public partial class _20261220132133_CurrencyPreferences : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name: "CurrencyDisplay",
            table: "UserPreferences",
            type: "text",
            nullable: false,
            defaultValue: "Automatic");

        migrationBuilder.AddColumn<string>(
            name: "CurrencyPosition",
            table: "UserPreferences",
            type: "text",
            nullable: false,
            defaultValue: "Automatic");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(
            name: "CurrencyDisplay",
            table: "UserPreferences");

        migrationBuilder.DropColumn(
            name: "CurrencyPosition",
            table: "UserPreferences");
    }
}
