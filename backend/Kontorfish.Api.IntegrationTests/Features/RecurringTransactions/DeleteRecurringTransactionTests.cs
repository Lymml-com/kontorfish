using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Authentication;
using Kontorfish.Api.IntegrationTests.Features.Transactions;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.IntegrationTests.Features.RecurringTransactions;

public sealed class DeleteRecurringTransactionTests(SharedApp sharedApp)
{
    [Fact]
    public async Task A_deleted_one_is_gone_and_its_transactions_only_lose_the_link()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct, startingBalance: 200_000);
            var rent = await SetUpWeeklyAsync(browser, account, "Rent", TransactionsApi.Today, ct);
            var salary = await SetUpWeeklyAsync(browser, account, "Salary", TransactionsApi.Today, ct);
            var before = await CreatedAsync(app, "Rent", ct);
            Assert.Equal(rent, before.RecurringTransactionId);

            using var deleted = await RecurringTransactionsApi.DeleteAsync(browser, rent, ct);

            Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
            var listed = Assert.Single(await RecurringTransactionsApi.ListAsync(browser, ct));
            Assert.Equal(salary, listed.GetProperty("id").GetGuid());
            var after = await CreatedAsync(app, "Rent", ct);
            Assert.Null(after.RecurringTransactionId);
            // Losing the link is a change, too.
            Assert.EquivalentWithExclusions(
                before, after, strict: true, nameof(Transaction.RecurringTransactionId), nameof(Transaction.Version));
            Assert.Equal(salary, (await CreatedAsync(app, "Salary", ct)).RecurringTransactionId);
            var (shown, _) = await TransactionsApi.ReadAsync(browser, account, ct);
            Assert.Equal(198_000, shown.GetProperty("balance").GetInt64());

            using var read = await RecurringTransactionsApi.GetAsync(browser, rent, ct);
            Assert.Equal(HttpStatusCode.NotFound, read.StatusCode);
            using var again = await RecurringTransactionsApi.DeleteAsync(browser, rent, ct);
            Assert.Equal(HttpStatusCode.NotFound, again.StatusCode);
        }
    }

    [Fact]
    public async Task One_that_has_changed_since_it_was_read_stays()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var next = TransactionsApi.Today.AddDays(7);
            var id = await SetUpWeeklyAsync(browser, account, "Rent", next, ct);
            var outdated = await RecurringTransactionsApi.ReadVersionAsync(browser, id, ct);
            using var edited = await RecurringTransactionsApi.PutAsync(
                browser,
                id,
                new { accountId = account, amount = -2_000, title = "Flat", intervalCount = 1, intervalUnit = "weeks", nextDate = next },
                ct);
            Assert.Equal(HttpStatusCode.NoContent, edited.StatusCode);

            using var rejected = await RecurringTransactionsApi.DeleteAsync(browser, id, ct, outdated);
            using var without = await browser.DeleteAsync(new Uri($"/api/recurring-transactions/{id}", UriKind.Relative), ct);

            Assert.Equal([HttpStatusCode.Conflict, HttpStatusCode.BadRequest], [rejected.StatusCode, without.StatusCode]);
            Assert.Equal("Flat", (await RecurringTransactionsApi.ReadAsync(browser, id, ct)).GetProperty("title").GetString());
        }
    }

    [Fact]
    public async Task One_of_another_User_answers_404_and_stays()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, admin) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        var (other, _) = await OtherUser.SignInAsync(app, ct);
        using (admin)
        using (other)
        {
            var account = await TransactionsApi.CreateAccountAsync(other, ct);
            var id = await SetUpWeeklyAsync(other, account, "Private", TransactionsApi.Today.AddDays(1), ct);

            using var response = await RecurringTransactionsApi.DeleteAsync(admin, id, ct);

            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            Assert.Single(await RecurringTransactionsApi.ListAsync(other, ct));
        }
    }

    [Fact]
    public async Task A_deletion_that_waits_for_what_is_being_created_is_rejected()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var id = await SetUpWeeklyAsync(browser, account, "Rent", TransactionsApi.Today.AddDays(7), ct);
            var version = await RecurringTransactionsApi.ReadVersionAsync(browser, id, ct);

            await using var worker = await Database.OpenAsync(app, ct);
            await using var creating = await worker.Database.BeginTransactionAsync(ct);
            var rent = await worker.LockRecurringTransactionAsync(id, ct);
            rent!.NextDate = TransactionsApi.Today;
            await worker.CreateDueAsync(rent, DateTimeOffset.UtcNow, ct);
            await worker.SaveChangesAsync(ct);
            var deleting = RecurringTransactionsApi.DeleteAsync(browser, id, ct, version);
            await Task.Delay(TimeSpan.FromMilliseconds(500), ct);
            Assert.False(deleting.IsCompleted);
            await creating.CommitAsync(ct);
            using var deleted = await deleting;

            Assert.Equal(HttpStatusCode.Conflict, deleted.StatusCode);
            Assert.Equal(id, (await CreatedAsync(app, "Rent", ct)).RecurringTransactionId);
        }
    }

    [Fact]
    public async Task A_deletion_that_waits_for_a_move_to_another_Account_is_rejected()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var other = await TransactionsApi.CreateAccountAsync(browser, ct, name: "Other");
            var id = await SetUpWeeklyAsync(browser, account, "Rent", TransactionsApi.Today.AddDays(7), ct);
            var version = await RecurringTransactionsApi.ReadVersionAsync(browser, id, ct);

            await using var editor = await Database.OpenAsync(app, ct);
            await using var editing = await editor.Database.BeginTransactionAsync(ct);
            var rent = await editor.LockRecurringTransactionAsync(id, ct);
            rent!.AccountId = other;
            await editor.SaveChangesAsync(ct);
            var deleting = RecurringTransactionsApi.DeleteAsync(browser, id, ct, version);
            await Task.Delay(TimeSpan.FromMilliseconds(500), ct);
            Assert.False(deleting.IsCompleted);
            await editing.CommitAsync(ct);
            using var deleted = await deleting;

            Assert.Equal(HttpStatusCode.Conflict, deleted.StatusCode);
            Assert.Single(await RecurringTransactionsApi.ListAsync(browser, ct));
        }
    }

    [Fact]
    public async Task Creating_what_is_due_waits_for_the_deletion_and_then_does_nothing()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var id = await SetUpWeeklyAsync(browser, account, "Rent", TransactionsApi.Today.AddDays(7), ct);

            // Due today, so that the worker would create a transaction if it didn't wait.
            await using var db = await Database.OpenAsync(app, ct);
            await using var deletion = await db.Database.BeginTransactionAsync(ct);
            var rent = await db.LockRecurringTransactionAsync(id, ct);
            rent!.NextDate = TransactionsApi.Today;
            await db.SaveChangesAsync(ct);
            await db.RecurringTransactions.Where(recurring => recurring.Id == id).ExecuteDeleteAsync(ct);
            await using var worker = await Database.OpenAsync(app, ct);
            var creating = worker.CreateDueAsync(id, TimeProvider.System, ct);
            await Task.Delay(TimeSpan.FromMilliseconds(500), ct);
            Assert.False(creating.IsCompleted);
            await deletion.CommitAsync(ct);
            await creating;

            Assert.Empty((await TransactionsApi.ReadAsync(browser, account, ct)).Transactions);
        }
    }

    private static async Task<Transaction> CreatedAsync(DistributedApplication app, string title, CancellationToken ct)
    {
        await using var db = await Database.OpenAsync(app, ct);
        return await db.Transactions.SingleAsync(transaction => transaction.Title == title, ct);
    }

    private static Task<Guid> SetUpWeeklyAsync(
        HttpClient browser, Guid account, string title, DateOnly firstDate, CancellationToken ct) =>
        RecurringTransactionsApi.SetUpAsync(
            browser,
            account,
            new
            {
                amount = -1_000,
                title,
                payeeName = "Someone",
                description = "Something",
                intervalCount = 1,
                intervalUnit = "weeks",
                firstDate,
                timeZone = "Etc/UTC",
            },
            ct);
}
