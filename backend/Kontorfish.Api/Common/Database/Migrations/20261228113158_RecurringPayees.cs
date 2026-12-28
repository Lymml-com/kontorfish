using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Kontorfish.Api.Common.Database.Migrations;

/// <inheritdoc />
public partial class _20261228113158_RecurringPayees : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<Guid>(
            name: "PayeeId",
            table: "RecurringTransactions",
            type: "uuid",
            nullable: true);

        migrationBuilder.AddColumn<Guid>(
            name: "PayeeWorkspaceId",
            table: "RecurringTransactions",
            type: "uuid",
            nullable: true);

        // A payee for each name in a Workspace that has none yet, compared as in SameName. Recurring transactions don't say when
        // they were set up, but the later one has the greater ID, so its spelling is used.
        migrationBuilder.Sql(
            """
            INSERT INTO "Payees" ("Id", "WorkspaceId", "Name")
            SELECT gen_random_uuid(), named."WorkspaceId", named."Name"
            FROM (
                SELECT DISTINCT ON (account."WorkspaceId", lower(btrim(r."Payee") COLLATE "und-x-icu"))
                    account."WorkspaceId", btrim(r."Payee") AS "Name"
                FROM "RecurringTransactions" r
                JOIN "Accounts" account ON account."Id" = r."AccountId"
                WHERE btrim(r."Payee") <> ''
                ORDER BY account."WorkspaceId", lower(btrim(r."Payee") COLLATE "und-x-icu"), r."Id" DESC
            ) named
            WHERE NOT EXISTS (
                SELECT 1 FROM "Payees" payee
                WHERE payee."WorkspaceId" = named."WorkspaceId"
                    AND lower(btrim(payee."Name") COLLATE "und-x-icu") = lower(btrim(named."Name") COLLATE "und-x-icu"));

            UPDATE "RecurringTransactions" r
            SET "PayeeId" = payee."Id", "PayeeWorkspaceId" = payee."WorkspaceId"
            FROM "Accounts" account
            JOIN "Payees" payee ON payee."WorkspaceId" = account."WorkspaceId"
            WHERE account."Id" = r."AccountId"
                AND lower(btrim(payee."Name") COLLATE "und-x-icu") = lower(btrim(r."Payee") COLLATE "und-x-icu");
            """);

        migrationBuilder.DropColumn(
            name: "Payee",
            table: "RecurringTransactions");

        migrationBuilder.CreateIndex(
            name: "IX_RecurringTransactions_AccountId_PayeeWorkspaceId",
            table: "RecurringTransactions",
            columns: new[] { "AccountId", "PayeeWorkspaceId" });

        migrationBuilder.CreateIndex(
            name: "IX_RecurringTransactions_PayeeId_PayeeWorkspaceId",
            table: "RecurringTransactions",
            columns: new[] { "PayeeId", "PayeeWorkspaceId" });

        migrationBuilder.AddCheckConstraint(
            name: "CK_RecurringTransactions_Payee",
            table: "RecurringTransactions",
            sql: "(\"PayeeId\" IS NULL) = (\"PayeeWorkspaceId\" IS NULL)");

        migrationBuilder.AddForeignKey(
            name: "FK_RecurringTransactions_Accounts_AccountId_PayeeWorkspaceId",
            table: "RecurringTransactions",
            columns: new[] { "AccountId", "PayeeWorkspaceId" },
            principalTable: "Accounts",
            principalColumns: new[] { "Id", "WorkspaceId" },
            onDelete: ReferentialAction.Restrict);

        migrationBuilder.AddForeignKey(
            name: "FK_RecurringTransactions_Payees_PayeeId_PayeeWorkspaceId",
            table: "RecurringTransactions",
            columns: new[] { "PayeeId", "PayeeWorkspaceId" },
            principalTable: "Payees",
            principalColumns: new[] { "Id", "WorkspaceId" },
            onDelete: ReferentialAction.Restrict);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropForeignKey(
            name: "FK_RecurringTransactions_Accounts_AccountId_PayeeWorkspaceId",
            table: "RecurringTransactions");

        migrationBuilder.DropForeignKey(
            name: "FK_RecurringTransactions_Payees_PayeeId_PayeeWorkspaceId",
            table: "RecurringTransactions");

        migrationBuilder.AddColumn<string>(
            name: "Payee",
            table: "RecurringTransactions",
            type: "character varying(100)",
            maxLength: 100,
            nullable: true);

        // The previous version only knows payees that a transaction names.
        migrationBuilder.Sql(
            """
            UPDATE "RecurringTransactions" r SET "Payee" = payee."Name" FROM "Payees" payee WHERE payee."Id" = r."PayeeId";

            DELETE FROM "Payees" payee WHERE NOT EXISTS (SELECT 1 FROM "Transactions" t WHERE t."PayeeId" = payee."Id");
            """);

        migrationBuilder.DropIndex(
            name: "IX_RecurringTransactions_AccountId_PayeeWorkspaceId",
            table: "RecurringTransactions");

        migrationBuilder.DropIndex(
            name: "IX_RecurringTransactions_PayeeId_PayeeWorkspaceId",
            table: "RecurringTransactions");

        migrationBuilder.DropCheckConstraint(
            name: "CK_RecurringTransactions_Payee",
            table: "RecurringTransactions");

        migrationBuilder.DropColumn(
            name: "PayeeId",
            table: "RecurringTransactions");

        migrationBuilder.DropColumn(
            name: "PayeeWorkspaceId",
            table: "RecurringTransactions");
    }
}
