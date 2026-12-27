using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Kontorfish.Api.Common.Database.Migrations;

/// <inheritdoc />
public partial class _20261227141204_Transfers : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<Guid>(
            name: "OtherSideId",
            table: "Transactions",
            type: "uuid",
            nullable: true);

        migrationBuilder.AddCheckConstraint(
            name: "CK_Transactions_Transfer",
            table: "Transactions",
            sql: "\"OtherSideId\" IS NULL OR (\"OtherSideId\" <> \"Id\" AND \"Type\" = 'Ordinary' AND \"Payee\" IS NULL)");

        // The other side has to link back, so that each is linked to exactly one other. EF Core can't declare such a foreign
        // key, whose columns can be null, so it isn't part of the model. Deferred, because the two are saved or deleted one
        // after the other; a transaction that leaves only one of them fails when it is committed.
        migrationBuilder.Sql(
            """
            ALTER TABLE "Transactions"
                ADD CONSTRAINT "UQ_Transactions_Id_OtherSideId" UNIQUE ("Id", "OtherSideId"),
                ADD CONSTRAINT "FK_Transactions_Transactions_OtherSide" FOREIGN KEY ("OtherSideId", "Id")
                    REFERENCES "Transactions" ("Id", "OtherSideId") DEFERRABLE INITIALLY DEFERRED;
            """);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(
            """
            ALTER TABLE "Transactions"
                DROP CONSTRAINT "FK_Transactions_Transactions_OtherSide",
                DROP CONSTRAINT "UQ_Transactions_Id_OtherSideId";
            """);

        migrationBuilder.DropCheckConstraint(
            name: "CK_Transactions_Transfer",
            table: "Transactions");

        migrationBuilder.DropColumn(
            name: "OtherSideId",
            table: "Transactions");
    }
}
