using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.IntegrationTests.Migrations;

public sealed class UniqueAccountNamesMigrationTests(SharedApp sharedApp)
{
    private const string LastMigrationWithDuplicates = "20261227141204_Transfers";

    [Fact]
    public async Task Numbers_all_but_the_oldest_of_the_Accounts_with_the_same_name()
    {
        var names = await MigrateAsync(["Savings", "Wallet", "SAVINGS", "savings"]);

        Assert.Equal(["Savings", "Wallet", "SAVINGS (2)", "savings (3)"], names);
    }

    [Fact]
    public async Task Skips_numbers_that_are_in_use()
    {
        var names = await MigrateAsync(["Savings", "Savings", "Savings", "savings (2)", "Savings (2)", "Savings (4)"]);

        Assert.Equal(["Savings", "Savings (3)", "Savings (5)", "savings (2)", "Savings (2) (2)", "Savings (4)"], names);
    }

    [Fact]
    public async Task Ignores_case_beyond_ASCII()
    {
        Assert.Equal(["Müll", "MÜLL (2)"], await MigrateAsync(["Müll", "MÜLL"]));
    }

    [Fact]
    public async Task Shortens_long_names_so_that_the_number_fits()
    {
        var longest = new string('a', 100);
        // The API counts an emoji as two characters, PostgreSQL as one.
        var emojis = string.Concat(Enumerable.Repeat("🐟", 50));

        var names = await MigrateAsync([longest, longest, new string('a', 96) + " (2)", emojis, emojis]);

        Assert.Equal(
            [longest, new string('a', 96) + " (3)", new string('a', 96) + " (2)", emojis, string.Concat(Enumerable.Repeat("🐟", 48)) + " (2)"],
            names);
        Assert.All(names, name => Assert.InRange(name.Length, 1, 100));
    }

    [Fact]
    public async Task Leaves_the_same_name_in_different_Workspaces_alone()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var oldInstance = await OldInstance.CreateAsync(sharedApp, LastMigrationWithDuplicates, ct);
        var first = await AddAccountsAsync(oldInstance, ["Savings"], ct);
        var second = await AddAccountsAsync(oldInstance, ["Savings"], ct);

        await oldInstance.Db.Database.MigrateAsync(ct);

        Assert.Equal(["Savings"], await ReadNamesAsync(oldInstance, first, ct));
        Assert.Equal(["Savings"], await ReadNamesAsync(oldInstance, second, ct));
    }

    /// <summary>Migrates one Workspace with Accounts of these names, the oldest first, and returns their new names.</summary>
    private async Task<List<string>> MigrateAsync(string[] names)
    {
        var ct = TestContext.Current.CancellationToken;
        await using var oldInstance = await OldInstance.CreateAsync(sharedApp, LastMigrationWithDuplicates, ct);
        var ids = await AddAccountsAsync(oldInstance, names, ct);

        await oldInstance.Db.Database.MigrateAsync(ct);

        return await ReadNamesAsync(oldInstance, ids, ct);
    }

    // In SQL, because later migrations may add columns to the model that this old schema lacks.
    private static async Task<List<Guid>> AddAccountsAsync(OldInstance oldInstance, string[] names, CancellationToken ct)
    {
        var database = oldInstance.Db.Database;
        var workspace = Guid.NewGuid();
        await database.ExecuteSqlAsync($"""INSERT INTO "Workspaces" ("Id") VALUES ({workspace})""", ct);
        var start = DateTimeOffset.UtcNow;
        // Their order comes from the time in the ID, as for those the API creates.
        var ids = names.Select((_, index) => Guid.CreateVersion7(start.AddMinutes(index))).ToList();
        foreach (var (id, name) in ids.Zip(names))
        {
            await database.ExecuteSqlAsync($"""
                INSERT INTO "Accounts" ("Id", "WorkspaceId", "Name", "Type", "Currency")
                VALUES ({id}, {workspace}, {name}, 'Savings', 'EUR')
                """, ct);
        }

        return ids;
    }

    private static async Task<List<string>> ReadNamesAsync(OldInstance oldInstance, List<Guid> ids, CancellationToken ct)
    {
        var names = await oldInstance.Db.Accounts.ToDictionaryAsync(account => account.Id, account => account.Name, ct);
        return [.. ids.Select(id => names[id])];
    }
}
