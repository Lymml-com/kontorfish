using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Kontorfish.Api.Common.Database.Migrations;

/// <inheritdoc />
public partial class _20261224170717_CreatedTransactions : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<Guid>(
            name: "RecurringTransactionId",
            table: "Transactions",
            type: "uuid",
            nullable: true);

        migrationBuilder.AddColumn<DateOnly>(
            name: "LastHandledDate",
            table: "RecurringTransactions",
            type: "date",
            nullable: true);

        migrationBuilder.CreateIndex(
            name: "IX_Transactions_RecurringTransactionId",
            table: "Transactions",
            column: "RecurringTransactionId");

        migrationBuilder.AddForeignKey(
            name: "FK_Transactions_RecurringTransactions_RecurringTransactionId",
            table: "Transactions",
            column: "RecurringTransactionId",
            principalTable: "RecurringTransactions",
            principalColumn: "Id",
            onDelete: ReferentialAction.SetNull);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropForeignKey(
            name: "FK_Transactions_RecurringTransactions_RecurringTransactionId",
            table: "Transactions");

        migrationBuilder.DropIndex(
            name: "IX_Transactions_RecurringTransactionId",
            table: "Transactions");

        migrationBuilder.DropColumn(
            name: "RecurringTransactionId",
            table: "Transactions");

        migrationBuilder.DropColumn(
            name: "LastHandledDate",
            table: "RecurringTransactions");
    }
}
