using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Authentication;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.IntegrationTests.Features.Transactions;

public sealed class DeleteTransactionTests(SharedApp sharedApp)
{
    [Fact]
    public async Task A_deleted_transaction_is_gone_and_no_longer_counts()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var coffee = await TransactionsApi.RecordAsync(browser, account, "Coffee", -350, new DateOnly(2026, 12, 1), ct);
            var salary = await TransactionsApi.RecordAsync(browser, account, "Salary", 300_000, new DateOnly(2026, 12, 1), ct);

            using var deleted = await TransactionsApi.DeleteAsync(browser, coffee, ct);

            Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
            var (shown, transactions) = await TransactionsApi.ReadAsync(browser, account, ct);
            Assert.Equal(salary, Assert.Single(transactions).GetProperty("id").GetGuid());
            Assert.Equal(300_000, shown.GetProperty("balance").GetInt64());
            using var read = await TransactionsApi.GetTransactionAsync(browser, coffee, ct);
            Assert.Equal(HttpStatusCode.NotFound, read.StatusCode);
            using var again = await TransactionsApi.DeleteAsync(browser, coffee, ct);
            Assert.Equal(HttpStatusCode.NotFound, again.StatusCode);
        }
    }

    [Fact]
    public async Task A_transaction_that_has_changed_since_it_was_read_stays()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var id = await TransactionsApi.RecordAsync(browser, account, "Coffee", -350, new DateOnly(2026, 12, 1), ct);
            var outdated = await TransactionsApi.ReadVersionAsync(browser, id, ct);
            using var edited = await TransactionsApi.PutAsync(
                browser, id, new { accountId = account, amount = -400, date = "2026-12-01", title = "Tea", timeZone = "UTC" }, ct);
            Assert.Equal(HttpStatusCode.NoContent, edited.StatusCode);

            using var rejected = await TransactionsApi.DeleteAsync(browser, id, ct, outdated);
            Assert.Equal(HttpStatusCode.Conflict, rejected.StatusCode);
            Assert.Equal("Tea", (await TransactionsApi.ReadTransactionAsync(browser, id, ct)).GetProperty("title").GetString());

            using var deleted = await TransactionsApi.DeleteAsync(browser, id, ct);
            Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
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
            var id = await TransactionsApi.RecordAsync(browser, account, "Coffee", -350, new DateOnly(2026, 12, 1), ct);
            var version = await TransactionsApi.ReadVersionAsync(browser, id, ct);

            await using var db = await Database.OpenAsync(app, ct);
            await using var moving = await db.Database.BeginTransactionAsync(ct);
            await db.Transactions.Where(t => t.Id == id).ExecuteUpdateAsync(update => update.SetProperty(t => t.AccountId, other), ct);
            var deleting = TransactionsApi.DeleteAsync(browser, id, ct, version);
            await Task.Delay(TimeSpan.FromMilliseconds(500), ct);
            Assert.False(deleting.IsCompleted);
            await moving.CommitAsync(ct);
            using var deleted = await deleting;

            Assert.Equal(HttpStatusCode.Conflict, deleted.StatusCode);
            Assert.Equal(id, Assert.Single((await TransactionsApi.ReadAsync(browser, other, ct)).Transactions).GetProperty("id").GetGuid());
        }
    }

    [Fact]
    public async Task The_opening_transaction_and_those_of_other_Users_stay()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, admin) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        var (other, _) = await OtherUser.SignInAsync(app, ct);
        using (admin)
        using (other)
        {
            var own = await TransactionsApi.CreateAccountAsync(admin, ct, startingBalance: 500);
            var opening = Assert.Single((await TransactionsApi.ReadAsync(admin, own, ct)).Transactions).GetProperty("id").GetGuid();
            var others = await TransactionsApi.CreateAccountAsync(other, ct);
            var othersId = await TransactionsApi.RecordAsync(other, others, "Private", -350, new DateOnly(2026, 12, 1), ct);

            foreach (var id in (Guid[])[opening, othersId])
            {
                using var response = await TransactionsApi.DeleteAsync(admin, id, ct);
                Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            }

            Assert.Single((await TransactionsApi.ReadAsync(admin, own, ct)).Transactions);
            Assert.Single((await TransactionsApi.ReadAsync(other, others, ct)).Transactions);
        }
    }
}
