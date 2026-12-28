using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Kontorfish.Api.IntegrationTests.Migrations;

public sealed class RecurringPayeesMigrationTests(SharedApp sharedApp)
{
    private const string LastMigrationWithRecurringPayeesAsText = "20261227162028_Payees";

    [Fact]
    public async Task Turns_the_payees_of_recurring_transactions_into_records_and_never_into_Accounts()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var oldInstance = await OldInstance.CreateAsync(sharedApp, LastMigrationWithRecurringPayeesAsText, ct);
        var db = oldInstance.Db;
        var (personal, checking) = await AddWorkspaceAsync(db, ct);
        var (business, till) = await AddWorkspaceAsync(db, ct);
        await AddTransactionAsync(db, checking, await AddPayeeAsync(db, personal, "Rewe", ct), personal, ct);

        var known = await AddRecurringAsync(db, checking, " REWE ", ct);
        var umlautUpper = await AddRecurringAsync(db, checking, "ÖKOLADEN", ct);
        var umlaut = await AddRecurringAsync(db, checking, "Ökoladen", ct);
        var likeAccount = await AddRecurringAsync(db, checking, "Checking", ct);
        var none = await AddRecurringAsync(db, checking, null, ct);
        var blank = await AddRecurringAsync(db, checking, " ", ct);
        var elsewhere = await AddRecurringAsync(db, till, "rewe", ct);

        await db.Database.MigrateAsync(ct);

        var payees = await db.RecurringTransactions
            .Select(r => new { r.Id, Name = r.Payee == null ? null : r.Payee.Name, r.PayeeWorkspaceId })
            .ToDictionaryAsync(r => r.Id, r => (r.Name, r.PayeeWorkspaceId), ct);
        Assert.Equal(
            new Dictionary<Guid, (string?, Guid?)>
            {
                [known] = ("Rewe", personal),
                // The spelling of the one set up last.
                [umlautUpper] = ("Ökoladen", personal),
                [umlaut] = ("Ökoladen", personal),
                [likeAccount] = ("Checking", personal),
                [none] = (null, null),
                [blank] = (null, null),
                [elsewhere] = ("rewe", business),
            },
            payees);
        Assert.Equal(
            ["Checking", "Rewe", "rewe", "Ökoladen"],
            (await db.Payees.Select(payee => payee.Name).ToListAsync(ct)).Order(StringComparer.Ordinal));
        Assert.Equal(1, await db.Transactions.CountAsync(ct));

        // Back to text, for whoever has to return to the previous version, which knows only the payees of transactions.
        await db.GetService<IMigrator>().MigrateAsync(LastMigrationWithRecurringPayeesAsText, ct);
        Assert.Equal(
            ["Checking", "Rewe", "rewe", "Ökoladen", "Ökoladen"],
            (await db.Database
                .SqlQuery<string>($"""SELECT "Payee" AS "Value" FROM "RecurringTransactions" WHERE "Payee" IS NOT NULL""")
                .ToListAsync(ct)).Order(StringComparer.Ordinal));
        Assert.Equal(["Rewe"], await db.Payees.Select(payee => payee.Name).ToListAsync(ct));
    }

    // In SQL, because the model no longer matches this old schema.
    private static async Task<(Guid Workspace, Guid Account)> AddWorkspaceAsync(DbContext db, CancellationToken ct)
    {
        var (workspace, account) = (Guid.NewGuid(), Guid.NewGuid());
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO "Workspaces" ("Id") VALUES ({workspace});
            INSERT INTO "Accounts" ("Id", "WorkspaceId", "Name", "Type", "Currency")
            VALUES ({account}, {workspace}, 'Checking', 'Checking', 'EUR');
            """,
            ct);
        return (workspace, account);
    }

    private static async Task<Guid> AddPayeeAsync(DbContext db, Guid workspace, string name, CancellationToken ct)
    {
        var id = Guid.NewGuid();
        await db.Database.ExecuteSqlAsync(
            $"""INSERT INTO "Payees" ("Id", "WorkspaceId", "Name") VALUES ({id}, {workspace}, {name})""", ct);
        return id;
    }

    private static Task<int> AddTransactionAsync(DbContext db, Guid account, Guid payee, Guid workspace, CancellationToken ct) =>
        db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO "Transactions"
                ("Id", "AccountId", "Type", "Date", "Amount", "Currency", "Title", "PayeeId", "PayeeWorkspaceId", "CreatedAt", "TimeZone")
            VALUES
                ({Guid.NewGuid()}, {account}, 'Ordinary', '2026-12-01', -100, 'EUR', 'Shopping', {payee}, {workspace}, now(), 'Etc/UTC')
            """,
            ct);

    /// <summary>With an ID that says when it was set up, like those that EF Core gives.</summary>
    private static async Task<Guid> AddRecurringAsync(DbContext db, Guid account, string? payee, CancellationToken ct)
    {
        await Task.Delay(TimeSpan.FromMilliseconds(2), ct);
        var id = Guid.CreateVersion7();
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO "RecurringTransactions"
                ("Id", "AccountId", "Amount", "Currency", "Title", "Payee", "IntervalCount", "IntervalUnit", "NextDate", "OriginalDay", "TimeZone")
            VALUES ({id}, {account}, -100, 'EUR', 'Shopping', {payee}, 1, 'Months', '2027-01-01', 1, 'Etc/UTC')
            """,
            ct);
        return id;
    }
}
