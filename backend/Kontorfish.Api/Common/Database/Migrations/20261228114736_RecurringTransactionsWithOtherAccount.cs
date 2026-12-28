using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Kontorfish.Api.Common.Database.Migrations;

/// <inheritdoc />
public partial class _20261228114736_RecurringTransactionsWithOtherAccount : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<Guid>(
            name: "OtherAccountId",
            table: "RecurringTransactions",
            type: "uuid",
            nullable: true);

        migrationBuilder.AddColumn<Guid>(
            name: "OtherAccountWorkspaceId",
            table: "RecurringTransactions",
            type: "uuid",
            nullable: true);

        migrationBuilder.CreateIndex(
            name: "IX_RecurringTransactions_AccountId_OtherAccountWorkspaceId",
            table: "RecurringTransactions",
            columns: new[] { "AccountId", "OtherAccountWorkspaceId" });

        migrationBuilder.CreateIndex(
            name: "IX_RecurringTransactions_OtherAccountId_Currency",
            table: "RecurringTransactions",
            columns: new[] { "OtherAccountId", "Currency" });

        migrationBuilder.CreateIndex(
            name: "IX_RecurringTransactions_OtherAccountId_OtherAccountWorkspaceId",
            table: "RecurringTransactions",
            columns: new[] { "OtherAccountId", "OtherAccountWorkspaceId" });

        migrationBuilder.AddCheckConstraint(
            name: "CK_RecurringTransactions_OtherAccount",
            table: "RecurringTransactions",
            sql: "(\"OtherAccountId\" IS NULL) = (\"OtherAccountWorkspaceId\" IS NULL) AND (\"OtherAccountId\" IS NULL OR (\"OtherAccountId\" <> \"AccountId\" AND \"PayeeId\" IS NULL))");

        migrationBuilder.AddForeignKey(
            name: "FK_RecurringTransactions_Accounts_AccountId_OtherAccountWorksp~",
            table: "RecurringTransactions",
            columns: new[] { "AccountId", "OtherAccountWorkspaceId" },
            principalTable: "Accounts",
            principalColumns: new[] { "Id", "WorkspaceId" },
            onDelete: ReferentialAction.Restrict);

        migrationBuilder.AddForeignKey(
            name: "FK_RecurringTransactions_Accounts_OtherAccountId_Currency",
            table: "RecurringTransactions",
            columns: new[] { "OtherAccountId", "Currency" },
            principalTable: "Accounts",
            principalColumns: new[] { "Id", "Currency" },
            onDelete: ReferentialAction.Restrict);

        migrationBuilder.AddForeignKey(
            name: "FK_RecurringTransactions_Accounts_OtherAccountId_OtherAccountW~",
            table: "RecurringTransactions",
            columns: new[] { "OtherAccountId", "OtherAccountWorkspaceId" },
            principalTable: "Accounts",
            principalColumns: new[] { "Id", "WorkspaceId" },
            onDelete: ReferentialAction.Restrict);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropForeignKey(
            name: "FK_RecurringTransactions_Accounts_AccountId_OtherAccountWorksp~",
            table: "RecurringTransactions");

        migrationBuilder.DropForeignKey(
            name: "FK_RecurringTransactions_Accounts_OtherAccountId_Currency",
            table: "RecurringTransactions");

        migrationBuilder.DropForeignKey(
            name: "FK_RecurringTransactions_Accounts_OtherAccountId_OtherAccountW~",
            table: "RecurringTransactions");

        migrationBuilder.DropIndex(
            name: "IX_RecurringTransactions_AccountId_OtherAccountWorkspaceId",
            table: "RecurringTransactions");

        migrationBuilder.DropIndex(
            name: "IX_RecurringTransactions_OtherAccountId_Currency",
            table: "RecurringTransactions");

        migrationBuilder.DropIndex(
            name: "IX_RecurringTransactions_OtherAccountId_OtherAccountWorkspaceId",
            table: "RecurringTransactions");

        migrationBuilder.DropCheckConstraint(
            name: "CK_RecurringTransactions_OtherAccount",
            table: "RecurringTransactions");

        migrationBuilder.DropColumn(
            name: "OtherAccountId",
            table: "RecurringTransactions");

        migrationBuilder.DropColumn(
            name: "OtherAccountWorkspaceId",
            table: "RecurringTransactions");
    }
}
