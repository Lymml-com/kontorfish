using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Transactions;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.IntegrationTests.Features.RecurringTransactions;

/// <summary>
/// The payees of transactions that a recurring one creates. It keeps its own payee as text (ADR 0018). For the worker, see
/// <see cref="WorkerTests"/>.
/// </summary>
public sealed class RecurringPayeeTests(SharedApp sharedApp)
{
    [Fact]
    public async Task What_it_creates_when_saved_uses_the_existing_payee_and_never_makes_a_transfer()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
            var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);
            await PayeesApi.RecordAsync(browser, savings, "Landlord", ct);

            await RecurringTransactionsApi.SetUpAsync(browser, account, Weekly("LANDLORD", TransactionsApi.Today), ct);
            await RecurringTransactionsApi.SetUpAsync(browser, account, Weekly("savings", TransactionsApi.Today), ct);
            // Until it creates something, its payee is only text.
            await RecurringTransactionsApi.SetUpAsync(browser, account, Weekly("Later", TransactionsApi.Today.AddDays(1)), ct);

            Assert.Equal(["Landlord", "savings"], await PayeesOfAsync(browser, account, ct));
            Assert.Single((await TransfersApi.ReadAsync(browser, savings, ct)).Transactions);
            Assert.Equal(["Landlord", "savings"], await PayeesApi.ListAsync(app, ct));
            Assert.Equal(
                ["LANDLORD", "Later", "savings"],
                (await RecurringTransactionsApi.ListAsync(browser, ct)).Select(r => r.GetProperty("payee").GetString()).Order(StringComparer.Ordinal));
        }
    }

    [Theory]
    [InlineData("BANK", "Bank")]
    [InlineData("Agency", "Agency", "Bank")]
    [InlineData(null, "Bank")]
    public async Task A_new_payee_for_all_is_found_or_created_and_the_old_one_deleted(string? payee, params string[] left)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (account, savings, rule, transfer) = await SetUpAsync(app, browser, ct);
            await PayeesApi.RecordAsync(browser, savings, "Bank", ct);
            var version = await TransfersApi.ReadVersionsAsync(browser, transfer, ct);

            using var saved = await RecurringTransactionsApi.PutAsync(
                browser, rule, Edit(account, payee, TransactionsApi.Today.AddDays(7)), ct);

            Assert.Equal(HttpStatusCode.NoContent, saved.StatusCode);
            var expected = payee == "BANK" ? "Bank" : payee;
            Assert.Equal([expected, expected, null], await PayeesOfAsync(browser, account, ct));
            Assert.Equal(version, await TransfersApi.ReadVersionsAsync(browser, transfer, ct));
            Assert.Equal(left, await PayeesApi.ListAsync(app, ct));
        }
    }

    [Fact]
    public async Task A_new_payee_for_all_creates_none_if_there_are_only_transfers()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (account, _, rule, transfer) = await SetUpAsync(app, browser, ct);
            foreach (var id in (await TransfersApi.ReadAsync(browser, account, ct)).Transactions.Where(id => id != transfer))
            {
                using var deleted = await TransactionsApi.DeleteAsync(browser, id, ct);
                Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
            }

            using var saved = await RecurringTransactionsApi.PutAsync(
                browser, rule, Edit(account, "Bank", TransactionsApi.Today.AddDays(7)), ct);

            Assert.Equal(HttpStatusCode.NoContent, saved.StatusCode);
            Assert.Empty(await PayeesApi.ListAsync(app, ct));
        }
    }

    [Fact]
    public async Task A_change_for_the_future_leaves_the_payees_of_what_was_created_and_was_due()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (account, _, rule, _) = await SetUpAsync(app, browser, ct);

            using var saved = await RecurringTransactionsApi.PutAsync(
                browser, rule, Edit(account, "Bank", TransactionsApi.Today.AddDays(7), applyTo: "future"), ct);

            Assert.Equal(HttpStatusCode.NoContent, saved.StatusCode);
            Assert.Equal(["Landlord", "Landlord", null], await PayeesOfAsync(browser, account, ct));
            Assert.Equal(["Landlord"], await PayeesApi.ListAsync(app, ct));
        }
    }

    [Fact]
    public async Task An_edit_that_is_rejected_after_creating_what_was_due_leaves_no_payee()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var (rule, version) = await SetUpDueAsync(app, browser, account, "Landlord", ct);

            using var rejected = await RecurringTransactionsApi.PutAsync(
                browser, rule, Edit(account, new string('a', 101), TransactionsApi.Today), ct, version);

            // The worker may have come first.
            Assert.True(rejected.StatusCode is HttpStatusCode.BadRequest or HttpStatusCode.Conflict, $"{rejected}");
            Assert.Equal(
                (await TransactionsApi.ReadAsync(browser, account, ct)).Transactions.Count, (await PayeesApi.ListAsync(app, ct)).Count);
        }
    }

    [Fact]
    public async Task Changing_all_locks_the_transactions_before_the_payees_as_an_edit_of_one_does()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var rule = await RecurringTransactionsApi.SetUpAsync(browser, account, Weekly("Landlord", TransactionsApi.Today), ct);
            var created = Assert.Single((await TransfersApi.ReadAsync(browser, account, ct)).Transactions);
            var workspace = await PayeesApi.WorkspaceOfAsync(app, account, ct);
            await using var other = await Database.OpenAsync(app, ct);

            // What an edit does: the transaction first, then the payees.
            await using var db = await Database.OpenAsync(app, ct);
            await using var editing = await db.Database.BeginTransactionAsync(ct);
            await db.LockSidesAsync(created, ct);
            // Due, so that the change also needs the old payee.
            await other.RecurringTransactions.Where(r => r.Id == rule)
                .ExecuteUpdateAsync(update => update.SetProperty(r => r.NextDate, TransactionsApi.Today), ct);
            var changing = RecurringTransactionsApi.PutAsync(browser, rule, Edit(account, "Bank", TransactionsApi.Today.AddDays(7)), ct);
            await Task.Delay(TimeSpan.FromMilliseconds(500), ct);
            Assert.False(changing.IsCompleted);
            await db.Database.ExecuteSqlAsync($"""SELECT 1 FROM "Workspaces" WHERE "Id" = {workspace} FOR NO KEY UPDATE NOWAIT""", ct);
            await editing.CommitAsync(ct);

            using var changed = await changing;
            Assert.True(changed.StatusCode is HttpStatusCode.NoContent or HttpStatusCode.Conflict, $"{changed}");
        }
    }

    public static object Weekly(string? payee, DateOnly firstDate) => new
    {
        amount = -5_000,
        title = "Rent",
        payee,
        intervalCount = 1,
        intervalUnit = "weeks",
        firstDate,
        timeZone = "Etc/UTC",
    };

    public static object Edit(Guid accountId, string? payee, DateOnly nextDate, string applyTo = "all") => new
    {
        accountId,
        amount = -5_000,
        title = "Rent",
        payee,
        intervalCount = 1,
        intervalUnit = "weeks",
        nextDate,
        applyTo,
    };

    /// <summary>A rule with the payee "Landlord" that has created three transactions, the last of which is now a transfer.</summary>
    private static async Task<(Guid Account, Guid Savings, Guid Rule, Guid Transfer)> SetUpAsync(
        DistributedApplication app, HttpClient browser, CancellationToken ct)
    {
        var account = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
        var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);
        var rule = await RecurringTransactionsApi.SetUpAsync(
            browser, account, Weekly("Landlord", TransactionsApi.Today.AddDays(7)), ct);
        await using (var db = await Database.OpenAsync(app, ct))
        await using (var creating = await db.Database.BeginTransactionAsync(ct))
        {
            var recurring = await db.LockRecurringTransactionAsync(rule, ct);
            recurring!.NextDate = TransactionsApi.Today.AddDays(-14);
            await db.CreateDueAsync(recurring, DateTimeOffset.UtcNow, ct);
            await db.SaveChangesAsync(ct);
            await creating.CommitAsync(ct);
        }

        var transfer = (await TransfersApi.ReadAsync(browser, account, ct)).Transactions[^1];
        using var turned = await TransactionsApi.PutAsync(
            browser,
            transfer,
            new
            {
                accountId = account,
                otherAccountId = savings,
                amount = -5_000,
                date = TransactionsApi.Today.AddDays(-14),
                title = "Rent",
                timeZone = "UTC",
            },
            ct);
        Assert.Equal(HttpStatusCode.NoContent, turned.StatusCode);
        return (account, savings, rule, transfer);
    }

    /// <summary>A rule that is due today and hasn't created anything yet, and its version.</summary>
    private static async Task<(Guid Rule, uint Version)> SetUpDueAsync(
        DistributedApplication app, HttpClient browser, Guid account, string payee, CancellationToken ct)
    {
        var rule = await RecurringTransactionsApi.SetUpAsync(browser, account, Weekly(payee, TransactionsApi.Today.AddDays(7)), ct);
        await using var db = await Database.OpenAsync(app, ct);
        await db.RecurringTransactions.Where(r => r.Id == rule)
            .ExecuteUpdateAsync(update => update.SetProperty(r => r.NextDate, TransactionsApi.Today), ct);
        return (rule, await RecurringTransactionsApi.ReadVersionAsync(browser, rule, ct));
    }

    /// <summary>The payees of the Account's transactions, in the order of the list.</summary>
    private static async Task<IEnumerable<string?>> PayeesOfAsync(HttpClient browser, Guid account, CancellationToken ct) =>
        (await TransactionsApi.ReadAsync(browser, account, ct)).Transactions
            .Select(transaction => transaction.GetProperty("payee").GetString())
            .OrderBy(payee => payee is null)
            .ThenBy(payee => payee, StringComparer.Ordinal);
}
