using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Kontorfish.Api.Common.Database.Migrations;

/// <inheritdoc />
public partial class _20261220120205_Transactions : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddUniqueConstraint(
            name: "AK_Accounts_Id_Currency",
            table: "Accounts",
            columns: new[] { "Id", "Currency" });

        migrationBuilder.CreateTable(
            name: "Transactions",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                AccountId = table.Column<Guid>(type: "uuid", nullable: false),
                Type = table.Column<string>(type: "text", nullable: false),
                Date = table.Column<DateOnly>(type: "date", nullable: false),
                Amount = table.Column<long>(type: "bigint", nullable: false),
                Currency = table.Column<string>(type: "character varying(3)", maxLength: 3, nullable: false),
                CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                TimeZone = table.Column<string>(type: "text", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Transactions", x => x.Id);
                table.ForeignKey(
                    name: "FK_Transactions_Accounts_AccountId_Currency",
                    columns: x => new { x.AccountId, x.Currency },
                    principalTable: "Accounts",
                    principalColumns: new[] { "Id", "Currency" },
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateIndex(
            name: "IX_Transactions_AccountId_Currency",
            table: "Transactions",
            columns: new[] { "AccountId", "Currency" });

        migrationBuilder.CreateIndex(
            name: "IX_Transactions_AccountId_Opening",
            table: "Transactions",
            column: "AccountId",
            unique: true,
            filter: "\"Type\" = 'Opening'");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "Transactions");

        migrationBuilder.DropUniqueConstraint(
            name: "AK_Accounts_Id_Currency",
            table: "Accounts");
    }
}
