using System.Text.Json;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Transactions;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.IntegrationTests.Features.RecurringTransactions;

public sealed class CreatedTransactionsTests(SharedApp sharedApp)
{
    [Fact]
    public async Task Saving_one_that_starts_today_creates_its_first_transaction()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct, startingBalance: 200_000);
            var today = TransactionsApi.Today;
            var before = DateTimeOffset.UtcNow.AddSeconds(-1);

            var id = await SetUpWeeklyRentAsync(browser, account, today, ct);
            await TransactionsApi.RecordAsync(browser, account, "By hand", -1_000, today, ct);

            var (shown, transactions) = await TransactionsApi.ReadAsync(browser, account, ct);
            Assert.Equal(79_000, shown.GetProperty("balance").GetInt64());
            var rent = await TransactionsApi.ReadTransactionAsync(browser, IdOf(transactions, "Rent"), ct);
            Assert.Equal(-120_000, rent.GetProperty("amount").GetInt64());
            Assert.Equal($"{today:yyyy-MM-dd}", rent.GetProperty("date").GetString());
            Assert.Equal("Landlord", rent.GetProperty("payee").GetString());
            Assert.Equal("Flat 3", rent.GetProperty("description").GetString());
            Assert.Equal(account, rent.GetProperty("account").GetProperty("id").GetGuid());
            var listed = Assert.Single(await RecurringTransactionsApi.ListAsync(browser, ct));
            Assert.Equal($"{today.AddDays(7):yyyy-MM-dd}", listed.GetProperty("nextDate").GetString());

            await using var db = await Database.OpenAsync(app, ct);
            var created = Assert.Single(await db.Transactions.Where(t => t.RecurringTransactionId != null).ToListAsync(ct));
            Assert.Equal(("Rent", id, "Etc/UTC"), (created.Title, created.RecurringTransactionId, created.TimeZone));
            Assert.InRange(created.CreatedAt, before, DateTimeOffset.UtcNow.AddSeconds(1));
        }
    }

    [Fact]
    public async Task Editing_moving_and_deleting_a_created_transaction_leaves_the_rule_alone()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var other = await TransactionsApi.CreateAccountAsync(browser, ct, name: "Other");
            var today = TransactionsApi.Today;
            var rule = await SetUpWeeklyRentAsync(browser, account, today, ct);
            var before = Assert.Single(await RecurringTransactionsApi.ListAsync(browser, ct)).GetRawText();
            var id = IdOf((await TransactionsApi.ReadAsync(browser, account, ct)).Transactions, "Rent");

            using var edited = await TransactionsApi.PutAsync(
                browser, id, new { accountId = other, amount = -110_000, date = today, title = "Less rent", timeZone = "UTC" }, ct);

            Assert.Equal(HttpStatusCode.NoContent, edited.StatusCode);
            Assert.Equal(id, IdOf((await TransactionsApi.ReadAsync(browser, other, ct)).Transactions, "Less rent"));
            Assert.Equal(before, Assert.Single(await RecurringTransactionsApi.ListAsync(browser, ct)).GetRawText());
            await using var db = await Database.OpenAsync(app, ct);
            Assert.Equal(rule, (await db.Transactions.SingleAsync(t => t.Id == id, ct)).RecurringTransactionId);

            using var deleted = await TransactionsApi.DeleteAsync(browser, id, ct);

            Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
            Assert.Equal(before, Assert.Single(await RecurringTransactionsApi.ListAsync(browser, ct)).GetRawText());
        }
    }

    [Fact]
    public async Task Those_who_create_what_is_due_wait_for_a_change_and_create_each_date_once()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var today = TransactionsApi.Today;
            var id = await SetUpWeeklyRentAsync(browser, account, today.AddDays(7), ct);

            // The missed dates and the new amount become visible to the others together, when the lock is released.
            await using var editor = await Database.OpenAsync(app, ct);
            await using var edit = await editor.Database.BeginTransactionAsync(ct);
            var rent = await editor.LockRecurringTransactionAsync(id, ct);
            rent!.NextDate = today.AddDays(-14);
            rent.Amount = -130_000;
            await editor.SaveChangesAsync(ct);
            var creating = Task.WhenAll(Enumerable.Range(0, 5).Select(_ => CreateDueAsync(app, id, ct)));
            await Task.Delay(TimeSpan.FromMilliseconds(500), ct);
            Assert.False(creating.IsCompleted);
            await edit.CommitAsync(ct);
            await creating;

            var (_, transactions) = await TransactionsApi.ReadAsync(browser, account, ct);
            Assert.Equal(
                new[] { today, today.AddDays(-7), today.AddDays(-14) }.Select(date => (-130_000L, $"{date:yyyy-MM-dd}")),
                transactions
                    .Where(transaction => transaction.GetProperty("type").GetString() == "ordinary")
                    .Select(transaction => (transaction.GetProperty("amount").GetInt64(), transaction.GetProperty("date").GetString()!)));
            var listed = Assert.Single(await RecurringTransactionsApi.ListAsync(browser, ct));
            Assert.Equal($"{today.AddDays(7):yyyy-MM-dd}", listed.GetProperty("nextDate").GetString());
        }
    }

    [Fact]
    public async Task A_created_transaction_says_where_it_comes_from_until_the_rule_is_deleted()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct, startingBalance: 200_000);
            var other = await TransactionsApi.CreateAccountAsync(browser, ct, name: "Other");
            var today = TransactionsApi.Today;
            var rule = await SetUpWeeklyRentAsync(browser, account, today, ct);
            var byHand = await TransactionsApi.RecordAsync(browser, account, "By hand", -1_000, today, ct);

            var transactions = (await TransactionsApi.ReadAsync(browser, account, ct)).Transactions;
            Assert.Equal(
                [("By hand", null), ("Rent", rule), (null, null)],
                transactions.Select(transaction => (transaction.GetProperty("title").GetString(), RuleIdOf(transaction))));
            var id = IdOf(transactions, "Rent");
            Assert.Equal((rule, "Rent"), await ReadRuleAsync(browser, id, ct));
            Assert.Null(await ReadRuleAsync(browser, byHand, ct));

            // Upcoming in its new Account, which the list reads separately. The rule keeps its own title.
            using var edited = await TransactionsApi.PutAsync(
                browser,
                id,
                new { accountId = other, amount = -110_000, date = today.AddDays(3), title = "Less rent", timeZone = "UTC" },
                ct);
            Assert.Equal(HttpStatusCode.NoContent, edited.StatusCode);
            Assert.Equal(rule, RuleIdOf(await ReadOnlyUpcomingAsync(browser, other, ct)));
            Assert.Equal((rule, "Rent"), await ReadRuleAsync(browser, id, ct));

            await using var db = await Database.OpenAsync(app, ct);
            Assert.Equal(1, await db.RecurringTransactions.Where(recurring => recurring.Id == rule).ExecuteDeleteAsync(ct));

            var kept = await ReadOnlyUpcomingAsync(browser, other, ct);
            Assert.Equal((id, null), (kept.GetProperty("id").GetGuid(), RuleIdOf(kept)));
            Assert.Null(await ReadRuleAsync(browser, id, ct));
        }
    }

    [Fact]
    public async Task Later_parts_of_the_list_say_it_too()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var rule = await SetUpWeeklyRentAsync(browser, account, TransactionsApi.Today, ct);
            for (var i = 1; i <= 50; i++)
            {
                await TransactionsApi.RecordAsync(browser, account, $"By hand {i}", -1, TransactionsApi.Today, ct);
            }

            var page = await TransactionsApi.ReadPageAsync(browser, account, "UTC", ct);
            Assert.All(page.GetProperty("transactions").EnumerateArray(), transaction => Assert.Null(RuleIdOf(transaction)));
            var part = await TransactionsApi.ReadMoreAsync(browser, account, page.GetProperty("moreTransactions").GetString()!, ct);

            Assert.Equal(rule, RuleIdOf(Assert.Single(part.GetProperty("transactions").EnumerateArray())));
        }
    }

    private static Guid? RuleIdOf(JsonElement listed)
    {
        var id = listed.GetProperty("recurringTransactionId");
        return id.ValueKind == JsonValueKind.Null ? null : id.GetGuid();
    }

    private static async Task<(Guid Id, string? Title)?> ReadRuleAsync(HttpClient browser, Guid transactionId, CancellationToken ct)
    {
        var rule = (await TransactionsApi.ReadTransactionAsync(browser, transactionId, ct)).GetProperty("recurringTransaction");
        return rule.ValueKind == JsonValueKind.Null
            ? null
            : (rule.GetProperty("id").GetGuid(), rule.GetProperty("title").GetString());
    }

    private static async Task<JsonElement> ReadOnlyUpcomingAsync(HttpClient browser, Guid account, CancellationToken ct) =>
        Assert.Single((await TransactionsApi.ReadPageAsync(browser, account, "UTC", ct)).GetProperty("upcoming").EnumerateArray());

    private static async Task CreateDueAsync(DistributedApplication app, Guid id, CancellationToken ct)
    {
        await using var db = await Database.OpenAsync(app, ct);
        await db.CreateDueAsync(id, TimeProvider.System, ct);
    }

    private static Task<Guid> SetUpWeeklyRentAsync(HttpClient browser, Guid account, DateOnly firstDate, CancellationToken ct) =>
        RecurringTransactionsApi.SetUpAsync(
            browser,
            account,
            new
            {
                amount = -120_000,
                title = "Rent",
                payee = "Landlord",
                description = "Flat 3",
                intervalCount = 1,
                intervalUnit = "weeks",
                firstDate,
                timeZone = "Etc/UTC",
            },
            ct);

    private static Guid IdOf(IEnumerable<JsonElement> transactions, string title) =>
        Assert.Single(transactions, transaction => transaction.GetProperty("title").GetString() == title)
            .GetProperty("id").GetGuid();
}
