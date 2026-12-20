using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Kontorfish.Api.Common.Database.Migrations;

/// <inheritdoc />
public partial class _20261220102829_Workspaces : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "Workspaces",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                Name = table.Column<string>(type: "text", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Workspaces", x => x.Id);
            });

        migrationBuilder.CreateTable(
            name: "WorkspaceMembers",
            columns: table => new
            {
                WorkspaceId = table.Column<Guid>(type: "uuid", nullable: false),
                UserId = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_WorkspaceMembers", x => new { x.WorkspaceId, x.UserId });
                table.ForeignKey(
                    name: "FK_WorkspaceMembers_AspNetUsers_UserId",
                    column: x => x.UserId,
                    principalTable: "AspNetUsers",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
                table.ForeignKey(
                    name: "FK_WorkspaceMembers_Workspaces_WorkspaceId",
                    column: x => x.WorkspaceId,
                    principalTable: "Workspaces",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateIndex(
            name: "IX_WorkspaceMembers_UserId",
            table: "WorkspaceMembers",
            column: "UserId");

        // Every existing User gets a Workspace of their own, like a new one does at sign-up.
        migrationBuilder.Sql("""
            WITH "New" AS MATERIALIZED (
                SELECT "Id" AS "UserId", gen_random_uuid() AS "WorkspaceId" FROM "AspNetUsers"
            ), "Created" AS (
                INSERT INTO "Workspaces" ("Id", "Name") SELECT "WorkspaceId", 'Personal' FROM "New"
            )
            INSERT INTO "WorkspaceMembers" ("WorkspaceId", "UserId") SELECT "WorkspaceId", "UserId" FROM "New";
            """);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "WorkspaceMembers");

        migrationBuilder.DropTable(
            name: "Workspaces");
    }
}
