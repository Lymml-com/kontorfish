using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Kontorfish.Api.IntegrationTests.Migrations;

public sealed class PayeesMigrationTests(SharedApp sharedApp)
{
    private const string LastMigrationWithPayeesAsText = "20261227141204_Transfers";

    private static readonly DateTimeOffset Entered = new(2026, 12, 1, 8, 0, 0, TimeSpan.Zero);

    [Fact]
    public async Task Turns_the_names_in_each_Workspace_into_payees_with_the_spelling_entered_last()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var oldInstance = await OldInstance.CreateAsync(sharedApp, LastMigrationWithPayeesAsText, ct);
        var db = oldInstance.Db;
        var personal = await AddWorkspaceAsync(db, ct);
        var checking = await AddAccountAsync(db, personal, "Checking", ct);
        var savings = await AddAccountAsync(db, personal, "Savings", ct);
        var business = await AddWorkspaceAsync(db, ct);
        var till = await AddAccountAsync(db, business, "Till", ct);

        // The date says nothing about when it was entered.
        var oldest = await AddTransactionAsync(db, checking, "REWE", entered: 1, date: new DateOnly(2026, 12, 24), ct);
        var latest = await AddTransactionAsync(db, savings, "Rewe", entered: 3, date: new DateOnly(2026, 1, 1), ct);
        var between = await AddTransactionAsync(db, checking, " rewe ", entered: 2, date: new DateOnly(2026, 12, 2), ct);
        var umlautUpper = await AddTransactionAsync(db, checking, "ÖKOLADEN", entered: 4, date: new DateOnly(2026, 12, 2), ct);
        var umlaut = await AddTransactionAsync(db, checking, "Ökoladen", entered: 5, date: new DateOnly(2026, 12, 2), ct);
        var similar = await AddTransactionAsync(db, checking, "Rewe Markt", entered: 6, date: new DateOnly(2026, 12, 2), ct);
        var none = await AddTransactionAsync(db, checking, null, entered: 7, date: new DateOnly(2026, 12, 2), ct);
        var elsewhere = await AddTransactionAsync(db, till, "rEWE", entered: 8, date: new DateOnly(2026, 12, 2), ct);
        var (side, other) = await AddTransferAsync(db, checking, savings, ct);

        await db.Database.MigrateAsync(ct);

        var payees = await db.Transactions
            .Select(t => new { t.Id, Name = t.Payee == null ? null : t.Payee.Name, t.PayeeWorkspaceId })
            .ToDictionaryAsync(t => t.Id, t => (t.Name, t.PayeeWorkspaceId), ct);
        Assert.Equal(
            new Dictionary<Guid, (string?, Guid?)>
            {
                [oldest] = ("Rewe", personal),
                [latest] = ("Rewe", personal),
                [between] = ("Rewe", personal),
                [umlautUpper] = ("Ökoladen", personal),
                [umlaut] = ("Ökoladen", personal),
                [similar] = ("Rewe Markt", personal),
                [none] = (null, null),
                [elsewhere] = ("rEWE", business),
                [side] = (null, null),
                [other] = (null, null),
            },
            payees);
        Assert.Equal(4, await db.Payees.CountAsync(ct));

        // Back to text, for whoever has to return to the previous version.
        await db.GetService<IMigrator>().MigrateAsync(LastMigrationWithPayeesAsText, ct);
        Assert.Equal(
            ["Rewe", "Rewe", "Rewe", "Rewe Markt", "rEWE", "Ökoladen", "Ökoladen"],
            (await db.Database.SqlQuery<string>($"""SELECT "Payee" AS "Value" FROM "Transactions" WHERE "Payee" IS NOT NULL""").ToListAsync(ct))
                .Order(StringComparer.Ordinal));
    }

    // In SQL, because the model no longer matches this old schema.
    private static async Task<Guid> AddWorkspaceAsync(DbContext db, CancellationToken ct)
    {
        var id = Guid.NewGuid();
        await db.Database.ExecuteSqlAsync($"""INSERT INTO "Workspaces" ("Id") VALUES ({id})""", ct);
        return id;
    }

    private static async Task<Guid> AddAccountAsync(DbContext db, Guid workspace, string name, CancellationToken ct)
    {
        var id = Guid.NewGuid();
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO "Accounts" ("Id", "WorkspaceId", "Name", "Type", "Currency") VALUES ({id}, {workspace}, {name}, 'Checking', 'EUR')
            """,
            ct);
        return id;
    }

    private static async Task<Guid> AddTransactionAsync(
        DbContext db, Guid account, string? payee, int entered, DateOnly date, CancellationToken ct)
    {
        var id = Guid.NewGuid();
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO "Transactions" ("Id", "AccountId", "Type", "Date", "Amount", "Currency", "Title", "Payee", "CreatedAt", "TimeZone")
            VALUES ({id}, {account}, 'Ordinary', {date}, -100, 'EUR', 'Shopping', {payee}, {Entered.AddHours(entered)}, 'Etc/UTC')
            """,
            ct);
        return id;
    }

    private static async Task<(Guid Side, Guid Other)> AddTransferAsync(DbContext db, Guid from, Guid to, CancellationToken ct)
    {
        var (side, other) = (Guid.NewGuid(), Guid.NewGuid());
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO "Transactions"
                ("Id", "OtherSideId", "AccountId", "Type", "Date", "Amount", "Currency", "Title", "CreatedAt", "TimeZone")
            VALUES
                ({side}, {other}, {from}, 'Ordinary', '2026-12-01', -100, 'EUR', 'Savings plan', {Entered}, 'Etc/UTC'),
                ({other}, {side}, {to}, 'Ordinary', '2026-12-01', 100, 'EUR', 'Savings plan', {Entered}, 'Etc/UTC')
            """,
            ct);
        return (side, other);
    }
}
