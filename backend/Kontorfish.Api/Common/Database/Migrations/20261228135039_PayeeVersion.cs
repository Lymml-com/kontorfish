using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Kontorfish.Api.Common.Database.Migrations;

/// <inheritdoc />
public partial class _20261228135039_PayeeVersion : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<uint>(
            name: "xmin",
            table: "Payees",
            type: "xid",
            rowVersion: true,
            nullable: false,
            defaultValue: 0u);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(
            name: "xmin",
            table: "Payees");
    }
}
