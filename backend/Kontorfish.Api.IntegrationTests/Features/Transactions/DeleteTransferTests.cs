using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Authentication;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.IntegrationTests.Features.Transactions;

public sealed class DeleteTransferTests(SharedApp sharedApp)
{
    [Fact]
    public async Task Deleting_either_side_deletes_both_and_nothing_else()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, savings, first, _) = await TransfersApi.RecordBetweenNewAccountsAsync(browser, ct);
            await TransfersApi.RecordAsync(browser, checking, savings, -300, ct);
            var second = (await TransfersApi.ReadAsync(browser, savings, ct)).Transactions[0];
            var coffee = await TransactionsApi.RecordAsync(browser, checking, "Coffee", -350, new DateOnly(2026, 12, 1), ct);

            foreach (var (id, left) in (ValueTuple<Guid, long>[])[(first, 300), (second, 0)])
            {
                using var deleted = await TransfersApi.DeleteAsync(
                    browser, id, await TransfersApi.ReadVersionsAsync(browser, id, ct), ct);
                Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
                Assert.Equal(-350 - left, (await TransfersApi.ReadAsync(browser, checking, ct)).Balance);
                Assert.Equal(left, (await TransfersApi.ReadAsync(browser, savings, ct)).Balance);
            }

            Assert.Equal(coffee, Assert.Single((await TransfersApi.ReadAsync(browser, checking, ct)).Transactions));
            Assert.Empty((await TransfersApi.ReadAsync(browser, savings, ct)).Transactions);
        }
    }

    [Fact]
    public async Task A_transfer_stays_if_either_side_has_changed_since_it_was_read()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (_, savings, side, other) = await TransfersApi.RecordBetweenNewAccountsAsync(browser, ct);
            foreach (var changed in (Guid[])[side, other])
            {
                var outdated = await TransfersApi.ReadVersionsAsync(browser, side, ct);
                await using var db = await Database.OpenAsync(app, ct);
                await db.Transactions.Where(t => t.Id == changed)
                    .ExecuteUpdateAsync(update => update.SetProperty(t => t.Title, "Holidays"), ct);
                await AssertKeptAsync(outdated);
            }

            // Who doesn't know that it is a transfer hasn't seen that this deletes the other side.
            var current = await TransfersApi.ReadVersionsAsync(browser, side, ct);
            await AssertKeptAsync((current.Version, null));

            async Task AssertKeptAsync((uint, uint?) versions)
            {
                using var rejected = await TransfersApi.DeleteAsync(browser, side, versions, ct);
                Assert.Equal(HttpStatusCode.Conflict, rejected.StatusCode);
                Assert.Equal(other, Assert.Single((await TransfersApi.ReadAsync(browser, savings, ct)).Transactions));
            }
        }
    }

    [Fact]
    public async Task Deletions_from_opposite_sides_at_the_same_time_do_not_block_each_other()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, savings, side, other) = await TransfersApi.RecordBetweenNewAccountsAsync(browser, ct);
            for (var i = 0; i < 20; i++)
            {
                var versions = await TransfersApi.ReadVersionsAsync(browser, side, ct);

                var responses = await Task.WhenAll(
                    TransfersApi.DeleteAsync(browser, side, versions, ct),
                    TransfersApi.DeleteAsync(browser, other, (versions.OtherVersion!.Value, versions.Version), ct));

                Assert.Equal(
                    [HttpStatusCode.NoContent, HttpStatusCode.NotFound], responses.Select(response => response.StatusCode).Order());
                Assert.Empty((await TransfersApi.ReadAsync(browser, checking, ct)).Transactions);
                Assert.Empty((await TransfersApi.ReadAsync(browser, savings, ct)).Transactions);
                side = await TransfersApi.RecordAsync(browser, checking, savings, -100, ct);
                other = Assert.Single((await TransfersApi.ReadAsync(browser, savings, ct)).Transactions);
            }
        }
    }

    [Fact]
    public async Task A_deletion_that_waits_for_a_change_to_the_other_side_is_rejected()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (_, savings, side, other) = await TransfersApi.RecordBetweenNewAccountsAsync(browser, ct);
            var versions = await TransfersApi.ReadVersionsAsync(browser, side, ct);

            await using var db = await Database.OpenAsync(app, ct);
            await using var changing = await db.Database.BeginTransactionAsync(ct);
            await db.Transactions.Where(t => t.Id == other)
                .ExecuteUpdateAsync(update => update.SetProperty(t => t.Title, "Holidays"), ct);
            var deleting = TransfersApi.DeleteAsync(browser, side, versions, ct);
            await Task.Delay(TimeSpan.FromMilliseconds(500), ct);
            Assert.False(deleting.IsCompleted);
            await changing.CommitAsync(ct);
            using var deleted = await deleting;

            Assert.Equal(HttpStatusCode.Conflict, deleted.StatusCode);
            Assert.Single((await TransfersApi.ReadAsync(browser, savings, ct)).Transactions);
        }
    }

    [Fact]
    public async Task A_transfer_in_another_Users_Workspace_is_not_found()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        var (other, _) = await OtherUser.SignInAsync(app, ct);
        using (browser)
        using (other)
        {
            var (_, savings, side, _) = await TransfersApi.RecordBetweenNewAccountsAsync(browser, ct);
            var versions = await TransfersApi.ReadVersionsAsync(browser, side, ct);

            using var read = await TransactionsApi.GetTransactionAsync(other, side, ct);
            using var deleted = await TransfersApi.DeleteAsync(other, side, versions, ct);
            using var edited = await TransactionsApi.PutAsync(other, side, new { accountId = savings, title = "Intruder" }, ct);

            Assert.All([read, deleted, edited], response => Assert.Equal(HttpStatusCode.NotFound, response.StatusCode));
            Assert.Single((await TransfersApi.ReadAsync(browser, savings, ct)).Transactions);
        }
    }
}
