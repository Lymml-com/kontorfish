using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Kontorfish.Api.Common.Database.Migrations;

/// <inheritdoc />
public partial class _20261219170257_FirstSignUps : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "FirstSignUps",
            columns: table => new
            {
                Id = table.Column<int>(type: "integer", nullable: false),
                CompletedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_FirstSignUps", x => x.Id);
            });

        // An instance that already has a User has had its first sign-up.
        migrationBuilder.Sql("""
            INSERT INTO "FirstSignUps" ("Id", "CompletedAt")
            SELECT 1, now() WHERE EXISTS (SELECT 1 FROM "AspNetUsers");
            """);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "FirstSignUps");
    }
}
