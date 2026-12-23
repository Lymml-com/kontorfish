using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Kontorfish.Api.Common.Database.Migrations;

/// <inheritdoc />
public partial class _20261220170207_TransactionDetails : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name: "Description",
            table: "Transactions",
            type: "character varying(5000)",
            maxLength: 5000,
            nullable: true);

        migrationBuilder.AddColumn<string>(
            name: "Payee",
            table: "Transactions",
            type: "character varying(100)",
            maxLength: 100,
            nullable: true);

        migrationBuilder.AddColumn<string>(
            name: "Title",
            table: "Transactions",
            type: "character varying(100)",
            maxLength: 100,
            nullable: true);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(
            name: "Description",
            table: "Transactions");

        migrationBuilder.DropColumn(
            name: "Payee",
            table: "Transactions");

        migrationBuilder.DropColumn(
            name: "Title",
            table: "Transactions");
    }
}
