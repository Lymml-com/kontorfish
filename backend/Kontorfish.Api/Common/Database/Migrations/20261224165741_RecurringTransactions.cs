using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Kontorfish.Api.Common.Database.Migrations;

/// <inheritdoc />
public partial class _20261224165741_RecurringTransactions : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "RecurringTransactions",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                AccountId = table.Column<Guid>(type: "uuid", nullable: false),
                Amount = table.Column<long>(type: "bigint", nullable: false),
                Currency = table.Column<string>(type: "character varying(3)", maxLength: 3, nullable: false),
                Title = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                Payee = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                Description = table.Column<string>(type: "character varying(5000)", maxLength: 5000, nullable: true),
                IntervalCount = table.Column<int>(type: "integer", nullable: false),
                IntervalUnit = table.Column<string>(type: "text", nullable: false),
                NextDate = table.Column<DateOnly>(type: "date", nullable: false),
                OriginalDay = table.Column<int>(type: "integer", nullable: false),
                EndDate = table.Column<DateOnly>(type: "date", nullable: true),
                TimeZone = table.Column<string>(type: "text", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_RecurringTransactions", x => x.Id);
                table.ForeignKey(
                    name: "FK_RecurringTransactions_Accounts_AccountId_Currency",
                    columns: x => new { x.AccountId, x.Currency },
                    principalTable: "Accounts",
                    principalColumns: new[] { "Id", "Currency" },
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateIndex(
            name: "IX_RecurringTransactions_AccountId_Currency",
            table: "RecurringTransactions",
            columns: new[] { "AccountId", "Currency" });
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "RecurringTransactions");
    }
}
