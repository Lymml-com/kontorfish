using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;

namespace Kontorfish.Api.IntegrationTests.Migrations;

public sealed class WorkspacesMigrationTests(SharedApp sharedApp)
{
    private const string LastMigrationWithoutWorkspaces = "20261219170257_FirstSignUps";

    [Fact]
    public async Task Gives_every_existing_User_a_Workspace_of_their_own()
    {
        var ct = TestContext.Current.CancellationToken;
        var app = await sharedApp.GetNewInstanceAsync(ct);
        var server = await app.GetConnectionStringAsync(KontorfishResources.Database, ct);
        // Not pooled, so that no connection is left open when the database is deleted.
        var oldInstance = new NpgsqlConnectionStringBuilder(server) { Database = "old-instance", Pooling = false };
        await using var db = Database.Open(oldInstance.ConnectionString);
        try
        {
            await db.GetService<IMigrator>().MigrateAsync(LastMigrationWithoutWorkspaces, ct);
            await AddUserAsync(db, "first@example.com", ct);
            await AddUserAsync(db, "second@example.com", ct);

            await db.Database.MigrateAsync(ct);

            var workspaces = await db.Workspaces.Include(w => w.Members).ToListAsync(ct);
            Assert.Equal(["Personal", "Personal"], workspaces.Select(w => w.Name));
            var users = await db.Users.Select(u => u.Id).ToListAsync(ct);
            Assert.Equal(users.Order(), workspaces.Select(w => Assert.Single(w.Members).UserId).Order());
        }
        finally
        {
            await db.Database.EnsureDeletedAsync(CancellationToken.None);
        }
    }

    // In SQL, because later migrations may add columns to the model that this old schema lacks.
    private static async Task AddUserAsync(DbContext db, string email, CancellationToken ct) =>
        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO "AspNetUsers" ("Id", "UserName", "Email", "IsAdmin", "EmailConfirmed", "PhoneNumberConfirmed",
                "TwoFactorEnabled", "LockoutEnabled", "AccessFailedCount")
            VALUES ({Guid.NewGuid()}, {email}, {email}, false, false, false, false, true, 0)
            """, ct);
}
