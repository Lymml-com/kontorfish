using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Kontorfish.Api.Common.Database.Migrations;

/// <inheritdoc />
public partial class _20261227160757_UniqueAccountNames : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        // Of several Accounts with the same name, the one created first keeps it, which their time-ordered IDs tell. The
        // others get the first free number. The lock keeps a container that still runs the old version from adding more.
        migrationBuilder.Sql(
            """
            LOCK TABLE "Accounts" IN SHARE ROW EXCLUSIVE MODE;

            DO $$
            DECLARE
                duplicate record;
                shortened text;
                suffix text;
                candidate text;
                number integer;
            BEGIN
                FOR duplicate IN
                    SELECT "Id", "WorkspaceId", "Name"
                    FROM (
                        SELECT *, row_number() OVER (
                            PARTITION BY "WorkspaceId", lower(btrim("Name") COLLATE "und-x-icu") ORDER BY "Id") AS "Position"
                        FROM "Accounts") AS "Numbered"
                    WHERE "Position" > 1
                    ORDER BY "Id"
                LOOP
                    number := 2;
                    LOOP
                        suffix := ' (' || number || ')';
                        shortened := btrim(duplicate."Name");
                        -- At most 100 characters as the API counts them: twice for those beyond U+FFFF, such as emojis.
                        WHILE length(shortened || suffix)
                            + length(regexp_replace(shortened, '[\u0001-\uFFFF]', '', 'g')) > 100
                        LOOP
                            shortened := rtrim(left(shortened, -1));
                        END LOOP;
                        candidate := shortened || suffix;
                        EXIT WHEN NOT EXISTS (
                            SELECT FROM "Accounts"
                            WHERE "WorkspaceId" = duplicate."WorkspaceId"
                                AND lower(btrim("Name") COLLATE "und-x-icu") = lower(candidate COLLATE "und-x-icu"));
                        number := number + 1;
                    END LOOP;
                    UPDATE "Accounts" SET "Name" = candidate WHERE "Id" = duplicate."Id";
                END LOOP;
            END $$;
            """);

        // The same expression as in SameName, so that queries compare names like the index.
        migrationBuilder.Sql(
            """
            CREATE UNIQUE INDEX "IX_Accounts_WorkspaceId_Name"
                ON "Accounts" ("WorkspaceId", lower(btrim("Name") COLLATE "und-x-icu"));
            """);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""DROP INDEX "IX_Accounts_WorkspaceId_Name";""");
    }
}
