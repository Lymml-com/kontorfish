using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Kontorfish.Api.Common.Database.Migrations;

/// <inheritdoc />
public partial class _20261227162028_Payees : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropCheckConstraint(
            name: "CK_Transactions_Transfer",
            table: "Transactions");

        migrationBuilder.AddColumn<Guid>(
            name: "PayeeId",
            table: "Transactions",
            type: "uuid",
            nullable: true);

        migrationBuilder.AddColumn<Guid>(
            name: "PayeeWorkspaceId",
            table: "Transactions",
            type: "uuid",
            nullable: true);

        migrationBuilder.AddUniqueConstraint(
            name: "AK_Accounts_Id_WorkspaceId",
            table: "Accounts",
            columns: new[] { "Id", "WorkspaceId" });

        migrationBuilder.CreateTable(
            name: "Payees",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                WorkspaceId = table.Column<Guid>(type: "uuid", nullable: false),
                Name = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Payees", x => x.Id);
                table.UniqueConstraint("AK_Payees_Id_WorkspaceId", x => new { x.Id, x.WorkspaceId });
                table.CheckConstraint("CK_Payees_Name", "\"Name\" <> '' AND \"Name\" = btrim(\"Name\")");
                table.ForeignKey(
                    name: "FK_Payees_Workspaces_WorkspaceId",
                    column: x => x.WorkspaceId,
                    principalTable: "Workspaces",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        // One payee for each name in a Workspace, compared as in SameName, with the spelling that was entered last.
        migrationBuilder.Sql(
            """
            INSERT INTO "Payees" ("Id", "WorkspaceId", "Name")
            SELECT gen_random_uuid(), named."WorkspaceId", named."Name"
            FROM (
                SELECT DISTINCT ON (account."WorkspaceId", lower(btrim(t."Payee") COLLATE "und-x-icu"))
                    account."WorkspaceId", btrim(t."Payee") AS "Name"
                FROM "Transactions" t
                JOIN "Accounts" account ON account."Id" = t."AccountId"
                WHERE btrim(t."Payee") <> ''
                ORDER BY account."WorkspaceId", lower(btrim(t."Payee") COLLATE "und-x-icu"), t."CreatedAt" DESC, t."Id" DESC
            ) named;

            UPDATE "Transactions" t
            SET "PayeeId" = payee."Id", "PayeeWorkspaceId" = payee."WorkspaceId"
            FROM "Accounts" account
            JOIN "Payees" payee ON payee."WorkspaceId" = account."WorkspaceId"
            WHERE account."Id" = t."AccountId"
                AND lower(btrim(payee."Name") COLLATE "und-x-icu") = lower(btrim(t."Payee") COLLATE "und-x-icu");
            """);

        migrationBuilder.DropColumn(
            name: "Payee",
            table: "Transactions");

        // The same expression as in SameName, so that queries compare names like the index.
        migrationBuilder.Sql(
            """
            CREATE UNIQUE INDEX "IX_Payees_WorkspaceId_Name"
                ON "Payees" ("WorkspaceId", lower(btrim("Name") COLLATE "und-x-icu"));
            """);

        migrationBuilder.CreateIndex(
            name: "IX_Transactions_AccountId_PayeeWorkspaceId",
            table: "Transactions",
            columns: new[] { "AccountId", "PayeeWorkspaceId" });

        migrationBuilder.CreateIndex(
            name: "IX_Transactions_PayeeId_PayeeWorkspaceId",
            table: "Transactions",
            columns: new[] { "PayeeId", "PayeeWorkspaceId" });

        migrationBuilder.AddCheckConstraint(
            name: "CK_Transactions_Payee",
            table: "Transactions",
            sql: "(\"PayeeId\" IS NULL) = (\"PayeeWorkspaceId\" IS NULL)");

        migrationBuilder.AddCheckConstraint(
            name: "CK_Transactions_Transfer",
            table: "Transactions",
            sql: "\"OtherSideId\" IS NULL OR (\"OtherSideId\" <> \"Id\" AND \"Type\" = 'Ordinary' AND \"PayeeId\" IS NULL)");

        migrationBuilder.CreateIndex(
            name: "IX_Payees_WorkspaceId",
            table: "Payees",
            column: "WorkspaceId");

        migrationBuilder.AddForeignKey(
            name: "FK_Transactions_Accounts_AccountId_PayeeWorkspaceId",
            table: "Transactions",
            columns: new[] { "AccountId", "PayeeWorkspaceId" },
            principalTable: "Accounts",
            principalColumns: new[] { "Id", "WorkspaceId" },
            onDelete: ReferentialAction.Restrict);

        migrationBuilder.AddForeignKey(
            name: "FK_Transactions_Payees_PayeeId_PayeeWorkspaceId",
            table: "Transactions",
            columns: new[] { "PayeeId", "PayeeWorkspaceId" },
            principalTable: "Payees",
            principalColumns: new[] { "Id", "WorkspaceId" },
            onDelete: ReferentialAction.Restrict);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropForeignKey(
            name: "FK_Transactions_Accounts_AccountId_PayeeWorkspaceId",
            table: "Transactions");

        migrationBuilder.DropForeignKey(
            name: "FK_Transactions_Payees_PayeeId_PayeeWorkspaceId",
            table: "Transactions");

        migrationBuilder.AddColumn<string>(
            name: "Payee",
            table: "Transactions",
            type: "character varying(100)",
            maxLength: 100,
            nullable: true);

        migrationBuilder.Sql(
            """
            UPDATE "Transactions" t SET "Payee" = payee."Name" FROM "Payees" payee WHERE payee."Id" = t."PayeeId";
            """);

        migrationBuilder.DropTable(
            name: "Payees");

        migrationBuilder.DropIndex(
            name: "IX_Transactions_AccountId_PayeeWorkspaceId",
            table: "Transactions");

        migrationBuilder.DropIndex(
            name: "IX_Transactions_PayeeId_PayeeWorkspaceId",
            table: "Transactions");

        migrationBuilder.DropCheckConstraint(
            name: "CK_Transactions_Payee",
            table: "Transactions");

        migrationBuilder.DropCheckConstraint(
            name: "CK_Transactions_Transfer",
            table: "Transactions");

        migrationBuilder.DropUniqueConstraint(
            name: "AK_Accounts_Id_WorkspaceId",
            table: "Accounts");

        migrationBuilder.DropColumn(
            name: "PayeeId",
            table: "Transactions");

        migrationBuilder.DropColumn(
            name: "PayeeWorkspaceId",
            table: "Transactions");

        migrationBuilder.AddCheckConstraint(
            name: "CK_Transactions_Transfer",
            table: "Transactions",
            sql: "\"OtherSideId\" IS NULL OR (\"OtherSideId\" <> \"Id\" AND \"Type\" = 'Ordinary' AND \"Payee\" IS NULL)");
    }
}
