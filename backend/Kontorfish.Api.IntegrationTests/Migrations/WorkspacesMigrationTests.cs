using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.IntegrationTests.Migrations;

public sealed class WorkspacesMigrationTests(SharedApp sharedApp)
{
    private const string LastMigrationWithoutWorkspaces = "20261219170257_FirstSignUps";
    private const string LastMigrationWithRequiredNames = "20261220120205_Transactions";

    [Fact]
    public async Task Gives_every_existing_User_a_Workspace_of_their_own()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var oldInstance = await OldInstance.CreateAsync(sharedApp, LastMigrationWithoutWorkspaces, ct);
        var db = oldInstance.Db;
        await AddUserAsync(db, "first@example.com", ct);
        await AddUserAsync(db, "second@example.com", ct);

        await db.Database.MigrateAsync(ct);

        var workspaces = await db.Workspaces.Include(w => w.Members).ToListAsync(ct);
        Assert.All(workspaces, w => Assert.Null(w.Name));
        var users = await db.Users.Select(u => u.Id).ToListAsync(ct);
        Assert.Equal(users.Order(), workspaces.Select(w => Assert.Single(w.Members).UserId).Order());
    }

    [Fact]
    public async Task Clears_the_name_of_existing_Workspaces_called_Personal_and_no_other()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var oldInstance = await OldInstance.CreateAsync(sharedApp, LastMigrationWithRequiredNames, ct);
        var db = oldInstance.Db;
        var personal = await AddWorkspaceAsync(db, "Personal", ct);
        var business = await AddWorkspaceAsync(db, "Business", ct);

        await db.Database.MigrateAsync(ct);

        var names = await db.Workspaces.ToDictionaryAsync(w => w.Id, w => w.Name, ct);
        Assert.Equal(2, names.Count);
        Assert.Null(names[personal]);
        Assert.Equal("Business", names[business]);
    }

    // In SQL, because later migrations may add columns to the model that this old schema lacks.
    private static async Task AddUserAsync(DbContext db, string email, CancellationToken ct) =>
        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO "AspNetUsers" ("Id", "UserName", "Email", "IsAdmin", "EmailConfirmed", "PhoneNumberConfirmed",
                "TwoFactorEnabled", "LockoutEnabled", "AccessFailedCount")
            VALUES ({Guid.NewGuid()}, {email}, {email}, false, false, false, false, true, 0)
            """, ct);

    private static async Task<Guid> AddWorkspaceAsync(DbContext db, string name, CancellationToken ct)
    {
        var id = Guid.NewGuid();
        await db.Database.ExecuteSqlAsync($"""INSERT INTO "Workspaces" ("Id", "Name") VALUES ({id}, {name})""", ct);
        return id;
    }
}
