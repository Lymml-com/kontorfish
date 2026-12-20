using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Kontorfish.Api.Common.Database.Migrations;

/// <inheritdoc />
public partial class _20261220124438_WorkspacesWithoutName : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AlterColumn<string>(
            name: "Name",
            table: "Workspaces",
            type: "text",
            nullable: true,
            oldClrType: typeof(string),
            oldType: "text");

        // No User can have chosen this name: until now, every Workspace got it and none could be renamed.
        migrationBuilder.Sql("""UPDATE "Workspaces" SET "Name" = NULL WHERE "Name" = 'Personal';""");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""UPDATE "Workspaces" SET "Name" = 'Personal' WHERE "Name" IS NULL;""");

        migrationBuilder.AlterColumn<string>(
            name: "Name",
            table: "Workspaces",
            type: "text",
            nullable: false,
            defaultValue: "",
            oldClrType: typeof(string),
            oldType: "text",
            oldNullable: true);
    }
}
