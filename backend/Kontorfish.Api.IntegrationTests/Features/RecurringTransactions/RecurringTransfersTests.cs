using System.Text.Json;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Transactions;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.IntegrationTests.Features.RecurringTransactions;

/// <summary>Transactions that a recurring one created and that a User has turned into transfers.</summary>
public sealed class RecurringTransfersTests(SharedApp sharedApp)
{
    [Fact]
    public async Task A_created_transaction_stays_linked_to_the_rule_as_a_transfer_and_both_sides_outlive_it()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, savings, rule, side, other) = await SetUpTransferAsync(browser, ct);

            Assert.Equal(rule, RuleIdOf(await TransactionsApi.ReadTransactionAsync(browser, side, ct)));
            Assert.Null(RuleIdOf(await TransactionsApi.ReadTransactionAsync(browser, other, ct)));

            using var deleted = await RecurringTransactionsApi.DeleteAsync(browser, rule, ct);

            Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
            Assert.Equal((-5_000, 5_000), await ReadBalancesAsync(browser, checking, savings, ct));
            Assert.Null(RuleIdOf(await TransactionsApi.ReadTransactionAsync(browser, side, ct)));
            Assert.Equal("Savings", OtherAccountOf(await TransactionsApi.ReadTransactionAsync(browser, side, ct)));
            Assert.Equal("Checking", OtherAccountOf(await TransactionsApi.ReadTransactionAsync(browser, other, ct)));
        }
    }

    [Fact]
    public async Task All_changes_the_amount_of_both_sides_but_the_texts_only_of_the_created_one()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, savings, rule, side, other) = await SetUpTransferAsync(browser, ct);
            // Another transfer into the same Account, which has nothing to do with the rule.
            var unrelated = await TransfersApi.RecordAsync(browser, checking, savings, -100, ct);
            var opened = await TransfersApi.ReadVersionsAsync(browser, other, ct);

            await SaveAsync(browser, rule, Rule(checking, -6_000, "Holidays", "Bank", "Every week"), ct);

            var created = await TransactionsApi.ReadTransactionAsync(browser, side, ct);
            Assert.Equal((-6_000, "Holidays", "Every week"), ReadFields(created));
            Assert.Equal(JsonValueKind.Null, created.GetProperty("payee").ValueKind);
            Assert.Equal("Savings", OtherAccountOf(created));
            Assert.Equal((6_000, "Plan", null), ReadFields(await TransactionsApi.ReadTransactionAsync(browser, other, ct)));
            Assert.Equal(-100, (await TransactionsApi.ReadTransactionAsync(browser, unrelated, ct)).GetProperty("amount").GetInt64());
            Assert.Equal((-6_100, 6_100), await ReadBalancesAsync(browser, checking, savings, ct));

            using var outdated = await TransfersApi.PutAsync(browser, other, Transfer(savings, checking, 1), opened, ct);
            Assert.Equal(HttpStatusCode.Conflict, outdated.StatusCode);
        }
    }

    [Fact]
    public async Task A_new_title_for_all_makes_a_form_that_was_opened_on_the_other_side_outdated()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, savings, rule, _, other) = await SetUpTransferAsync(browser, ct);
            var opened = await TransfersApi.ReadVersionsAsync(browser, other, ct);

            await SaveAsync(browser, rule, Rule(checking, -5_000, "Holidays"), ct);

            using var outdated = await TransfersApi.PutAsync(browser, other, Transfer(savings, checking, 1), opened, ct);
            Assert.Equal(HttpStatusCode.Conflict, outdated.StatusCode);
        }
    }

    [Fact]
    public async Task A_new_payee_for_all_leaves_transfers_untouched()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, _, rule, side, other) = await SetUpTransferAsync(browser, ct);
            var before = await TransfersApi.ReadVersionsAsync(browser, side, ct);

            await SaveAsync(browser, rule, Rule(checking, -5_000, "Plan", "Bank"), ct);

            Assert.Equal(before, await TransfersApi.ReadVersionsAsync(browser, side, ct));
            Assert.Equal("Checking", OtherAccountOf(await TransactionsApi.ReadTransactionAsync(browser, other, ct)));
        }
    }

    [Fact]
    public async Task Changing_all_at_the_same_time_as_either_side_keeps_them_opposite()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var checking = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
            var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);
            var rule = await SetUpAsync(browser, checking, ct);
            await AddMissedAsync(app, rule, 40, ct);
            var ids = (await TransfersApi.ReadAsync(browser, checking, ct)).Transactions;

            for (var i = 0; i < ids.Count; i += 4)
            {
                var others = new Guid[2];
                for (var j = 0; j < 2; j++)
                {
                    await TurnIntoTransferAsync(browser, ids[i + j], checking, savings, ct);
                    others[j] = await ReadOtherSideAsync(app, ids[i + j], ct);
                }

                var versions = await TransfersApi.ReadVersionsAsync(browser, others[0], ct);
                var deleted = await TransfersApi.ReadVersionsAsync(browser, others[1], ct);
                var expense = await TransactionsApi.ReadVersionAsync(browser, ids[i + 2], ct);
                var responses = await Task.WhenAll(
                    RecurringTransactionsApi.PutAsync(browser, rule, Rule(checking, -6_000 - i, "Plan"), ct),
                    TransfersApi.PutAsync(browser, others[0], Transfer(savings, checking, 7_000 + i), versions, ct),
                    TransfersApi.DeleteAsync(browser, others[1], deleted, ct),
                    TransactionsApi.PutAsync(browser, ids[i + 2], Transfer(checking, savings, -8_000 - i), ct, expense));

                Assert.Equal(HttpStatusCode.NoContent, responses[0].StatusCode);
                Assert.All(
                    responses,
                    response => Assert.True(response.StatusCode is HttpStatusCode.NoContent or HttpStatusCode.Conflict, $"{response}"));
                await using var db = await Database.OpenAsync(app, ct);
                Assert.All(
                    await db.Transactions
                        .Where(t => t.RecurringTransactionId == rule && t.OtherSideId != null)
                        .Join(db.Transactions, t => t.OtherSideId, o => o.Id, (t, o) => new { t.Amount, Other = o.Amount })
                        .ToListAsync(ct),
                    sides => Assert.Equal(-sides.Amount, sides.Other));
            }
        }
    }

    [Fact]
    public async Task Changing_all_locks_the_sides_in_the_same_order_as_an_edit_of_the_transfer()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, savings, rule, side, other) = await SetUpTransferAsync(browser, ct);
            // IDs usually ascend, which would hide a wrong order. Now, the other side comes first.
            var first = new Guid("00000000-0000-0000-0000-000000000001");
            await using var db = await Database.OpenAsync(app, ct);
            await db.Database.ExecuteSqlAsync(
                $"""
                UPDATE "Transactions" SET
                    "Id" = CASE WHEN "Id" = {other} THEN {first} ELSE "Id" END,
                    "OtherSideId" = CASE WHEN "Id" = {side} THEN {first} ELSE "OtherSideId" END
                WHERE "Id" IN ({side}, {other})
                """,
                ct);

            // What an edit does, one side after the other.
            await using var editing = await db.Database.BeginTransactionAsync(ct);
            await db.Database.ExecuteSqlAsync($"""SELECT 1 FROM "Transactions" WHERE "Id" = {first} FOR UPDATE""", ct);
            var changing = RecurringTransactionsApi.PutAsync(browser, rule, Rule(checking, -6_000, "Plan"), ct);
            await Task.Delay(TimeSpan.FromMilliseconds(500), ct);
            Assert.False(changing.IsCompleted);
            await db.Database.ExecuteSqlAsync($"""SELECT 1 FROM "Transactions" WHERE "Id" = {side} FOR UPDATE NOWAIT""", ct);
            await editing.CommitAsync(ct);

            using var changed = await changing;
            Assert.Equal(HttpStatusCode.NoContent, changed.StatusCode);
            Assert.Equal((-6_000, 6_000), await ReadBalancesAsync(browser, checking, savings, ct));
        }
    }

    [Fact]
    public async Task Changing_all_waits_for_a_transaction_that_is_becoming_a_transfer_and_then_changes_its_other_side()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var checking = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
            var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);
            var rule = await SetUpAsync(browser, checking, ct);
            var side = Assert.Single((await TransfersApi.ReadAsync(browser, checking, ct)).Transactions);
            var version = await RecurringTransactionsApi.ReadVersionAsync(browser, rule, ct);

            // Holds up the edit that turns it into a transfer, while that keeps the rule from being changed.
            await using var db = await Database.OpenAsync(app, ct);
            await using var holding = await db.Database.BeginTransactionAsync(ct);
            await db.Database.ExecuteSqlAsync($"""SELECT 1 FROM "Transactions" WHERE "Id" = {side} FOR UPDATE""", ct);
            var turning = TurnIntoTransferAsync(browser, side, checking, savings, ct);
            await Task.Delay(TimeSpan.FromMilliseconds(500), ct);
            var changing = RecurringTransactionsApi.PutAsync(browser, rule, Rule(checking, -6_000, "Plan"), ct, version);
            await Task.Delay(TimeSpan.FromMilliseconds(500), ct);
            Assert.False(turning.IsCompleted);
            Assert.False(changing.IsCompleted);
            await holding.CommitAsync(ct);

            await turning;
            using var changed = await changing;
            Assert.Equal(HttpStatusCode.NoContent, changed.StatusCode);
            Assert.Equal((-6_000, 6_000), await ReadBalancesAsync(browser, checking, savings, ct));
        }
    }

    /// <summary>A rule for 50.00 a week, whose transaction of today goes from "Checking" to "Savings".</summary>
    private static async Task<(Guid Checking, Guid Savings, Guid Rule, Guid Side, Guid Other)> SetUpTransferAsync(
        HttpClient browser, CancellationToken ct)
    {
        var checking = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
        var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);
        var rule = await SetUpAsync(browser, checking, ct);
        var side = Assert.Single((await TransfersApi.ReadAsync(browser, checking, ct)).Transactions);
        await TurnIntoTransferAsync(browser, side, checking, savings, ct);
        return (checking, savings, rule, side, Assert.Single((await TransfersApi.ReadAsync(browser, savings, ct)).Transactions));
    }

    private static Task<Guid> SetUpAsync(HttpClient browser, Guid account, CancellationToken ct) =>
        RecurringTransactionsApi.SetUpAsync(
            browser,
            account,
            new
            {
                amount = -5_000,
                title = "Plan",
                intervalCount = 1,
                intervalUnit = "weeks",
                firstDate = TransactionsApi.Today,
                timeZone = "Etc/UTC",
            },
            ct);

    /// <summary>Copies the only transaction of the rule, as if it had been due more often.</summary>
    private static async Task AddMissedAsync(DistributedApplication app, Guid rule, int total, CancellationToken ct)
    {
        await using var db = await Database.OpenAsync(app, ct);
        var first = await db.Transactions.SingleAsync(t => t.RecurringTransactionId == rule, ct);
        db.Transactions.AddRange(Enumerable.Range(1, total - 1).Select(_ => new Api.Common.Accounts.Transaction
        {
            AccountId = first.AccountId,
            RecurringTransactionId = rule,
            Type = first.Type,
            Date = first.Date,
            Amount = first.Amount,
            Currency = first.Currency,
            Title = first.Title,
            CreatedAt = first.CreatedAt,
            TimeZone = first.TimeZone,
        }));
        await db.SaveChangesAsync(ct);
    }

    private static async Task<Guid> ReadOtherSideAsync(DistributedApplication app, Guid id, CancellationToken ct)
    {
        await using var db = await Database.OpenAsync(app, ct);
        return (await db.Transactions.SingleAsync(t => t.Id == id, ct)).OtherSideId!.Value;
    }

    private static async Task TurnIntoTransferAsync(
        HttpClient browser, Guid id, Guid accountId, Guid otherAccountId, CancellationToken ct)
    {
        using var edited = await TransactionsApi.PutAsync(browser, id, Transfer(accountId, otherAccountId, -5_000), ct);
        Assert.Equal(HttpStatusCode.NoContent, edited.StatusCode);
    }

    private static async Task SaveAsync(HttpClient browser, Guid rule, object edit, CancellationToken ct)
    {
        using var saved = await RecurringTransactionsApi.PutAsync(browser, rule, edit, ct);
        Assert.Equal(HttpStatusCode.NoContent, saved.StatusCode);
    }

    private static object Transfer(Guid accountId, Guid otherAccountId, long amount) =>
        new { accountId, otherAccountId, amount, date = TransactionsApi.Today, title = "Plan", timeZone = "UTC" };

    private static object Rule(Guid accountId, long amount, string title, string? payee = null, string? description = null) => new
    {
        accountId,
        amount,
        title,
        payee,
        description,
        intervalCount = 1,
        intervalUnit = "weeks",
        nextDate = TransactionsApi.Today.AddDays(7),
        applyTo = "all",
    };

    private static (long Amount, string? Title, string? Description) ReadFields(JsonElement transaction) => (
        transaction.GetProperty("amount").GetInt64(),
        transaction.GetProperty("title").GetString(),
        transaction.GetProperty("description").GetString());

    private static Guid? RuleIdOf(JsonElement transaction)
    {
        var rule = transaction.GetProperty("recurringTransaction");
        return rule.ValueKind == JsonValueKind.Null ? null : rule.GetProperty("id").GetGuid();
    }

    private static string? OtherAccountOf(JsonElement transaction) =>
        transaction.GetProperty("otherAccount").GetProperty("name").GetString();

    private static async Task<(long, long)> ReadBalancesAsync(
        HttpClient browser, Guid checking, Guid savings, CancellationToken ct) => (
        (await TransfersApi.ReadAsync(browser, checking, ct)).Balance,
        (await TransfersApi.ReadAsync(browser, savings, ct)).Balance);
}
