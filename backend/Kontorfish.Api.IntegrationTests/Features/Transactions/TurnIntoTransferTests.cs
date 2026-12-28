using System.Text.Json;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.IntegrationTests.Features.Transactions;

/// <summary>Picking another Account for a transaction that exists already.</summary>
public sealed class TurnIntoTransferTests(SharedApp sharedApp)
{
    private static readonly DateOnly Recorded = new(2026, 12, 1);

    [Fact]
    public async Task Picking_an_Account_adds_the_other_side_as_the_transaction_is_saved_and_replaces_the_payee()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var checking = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
            var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);
            using var recorded = await TransactionsApi.PostAsync(
                browser, checking, new { amount = -350, date = Recorded, title = "Coffee", payeeName = "Bank", timeZone = "UTC" }, ct);
            var id = (await recorded.Content.ReadFromJsonAsync<JsonElement>(ct)).GetProperty("id").GetGuid();

            using var edited = await TransactionsApi.PutAsync(
                browser,
                id,
                new
                {
                    accountId = checking,
                    otherAccountId = savings,
                    amount = -400,
                    date = "2026-12-02",
                    title = "To savings",
                    description = "December",
                    timeZone = "UTC",
                },
                ct);

            Assert.Equal(HttpStatusCode.NoContent, edited.StatusCode);
            var (balance, transactions) = await TransfersApi.ReadAsync(browser, savings, ct);
            var otherId = Assert.Single(transactions);
            Assert.Equal((-400, 400), ((await TransfersApi.ReadAsync(browser, checking, ct)).Balance, balance));
            await AssertSideAsync(id, -400, "Savings");
            await AssertSideAsync(otherId, 400, "Checking");

            async Task AssertSideAsync(Guid side, long amount, string otherAccount)
            {
                var read = await TransactionsApi.ReadTransactionAsync(browser, side, ct);
                Assert.Equal(amount, read.GetProperty("amount").GetInt64());
                Assert.Equal("2026-12-02", read.GetProperty("date").GetString());
                Assert.Equal("To savings", read.GetProperty("title").GetString());
                Assert.Equal("December", read.GetProperty("description").GetString());
                Assert.Equal(JsonValueKind.Null, read.GetProperty("payee").ValueKind);
                Assert.Equal(otherAccount, read.GetProperty("otherAccount").GetProperty("name").GetString());
            }
        }
    }

    [Fact]
    public async Task One_edit_can_move_the_transaction_and_pick_the_Account_it_was_in()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var checking = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
            var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);
            var id = await TransactionsApi.RecordAsync(browser, checking, "Coffee", -350, Recorded, ct);

            using var edited = await TransactionsApi.PutAsync(browser, id, Transfer(savings, checking), ct);

            Assert.Equal(HttpStatusCode.NoContent, edited.StatusCode);
            var moved = await TransfersApi.ReadAsync(browser, savings, ct);
            Assert.Equal((-350, id), (moved.Balance, Assert.Single(moved.Transactions)));
            Assert.Equal(350, (await TransfersApi.ReadAsync(browser, checking, ct)).Balance);
        }
    }

    [Fact]
    public async Task What_is_wrong_with_the_Account_is_reported_with_everything_else_and_nothing_is_saved()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var checking = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
            var id = await TransactionsApi.RecordAsync(browser, checking, "Coffee", -350, Recorded, ct);
            var before = await TransactionsApi.ReadTransactionAsync(browser, id, ct);

            foreach (var (otherAccountId, error) in (ValueTuple<Guid, string>[])[
                (checking, "#/otherAccountId otherAccount.same {}"),
                (Guid.NewGuid(), "#/otherAccountId otherAccount.unknown {}")])
            {
                using var rejected = await TransactionsApi.PutAsync(
                    browser,
                    id,
                    new { accountId = checking, otherAccountId, payeeName = "Bank", amount = 0, date = Recorded, title = "Changed", timeZone = "UTC" },
                    ct);
                Assert.Equal(
                    [error, "#/amount amount.zero {}", "#/payeeName payee.withOtherAccount {}"], await InputErrors.ReadAsync(rejected, ct));
            }

            Assert.True(JsonElement.DeepEquals(before, await TransactionsApi.ReadTransactionAsync(browser, id, ct)));
        }
    }

    [Fact]
    public async Task A_date_before_the_start_of_the_other_Account_has_to_be_accepted()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var checking = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
            var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);
            var id = await TransactionsApi.RecordAsync(browser, checking, "Coffee", -350, Recorded, ct);
            foreach (var account in (Guid[])[checking, savings])
            {
                using var added = await TransactionsApi.AddStartingBalanceAsync(
                    browser, account, new { amount = 10_000, date = "2026-12-05", acceptBeforeStart = true, timeZone = "UTC" }, ct);
                Assert.Equal(HttpStatusCode.Created, added.StatusCode);
            }

            // The date in its own Account stays the same, so only the new side is asked about.
            using var warned = await TransactionsApi.PutAsync(browser, id, Transfer(checking, savings), ct);
            Assert.Equal(
                ["""#/date date.beforeStart {"start":"2026-12-05","account":"Savings"}"""], await InputErrors.ReadAsync(warned, ct));
            using var both = await TransactionsApi.PutAsync(browser, id, Transfer(checking, savings, "2026-12-02"), ct);
            Assert.Equal(
                [
                    """#/date date.beforeStart {"start":"2026-12-05","account":"Checking"}""",
                    """#/date date.beforeStart {"start":"2026-12-05","account":"Savings"}""",
                ],
                await InputErrors.ReadAsync(both, ct));
            Assert.Equal(10_000, (await TransfersApi.ReadAsync(browser, savings, ct)).Balance);

            using var accepted = await TransactionsApi.PutAsync(browser, id, Transfer(checking, savings, accept: true), ct);
            Assert.Equal(HttpStatusCode.NoContent, accepted.StatusCode);
            Assert.Equal(10_350, (await TransfersApi.ReadAsync(browser, savings, ct)).Balance);
        }
    }

    [Fact]
    public async Task A_starting_balance_cannot_become_part_of_a_transfer()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var checking = await TransactionsApi.CreateAccountAsync(browser, ct, startingBalance: 10_000);
            var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);
            var opening = Assert.Single((await TransfersApi.ReadAsync(browser, checking, ct)).Transactions);

            using var response = await TransactionsApi.PutAsync(browser, opening, Transfer(checking, savings), ct, version: 0);

            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            Assert.Empty((await TransfersApi.ReadAsync(browser, savings, ct)).Transactions);
        }
    }

    [Fact]
    public async Task Of_several_edits_of_the_same_version_only_one_adds_another_side()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var checking = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
            var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);
            var id = await TransactionsApi.RecordAsync(browser, checking, "Coffee", -350, Recorded, ct);
            var version = await TransactionsApi.ReadVersionAsync(browser, id, ct);

            var responses = await Task.WhenAll(Enumerable.Range(0, 5)
                .Select(_ => TransactionsApi.PutAsync(browser, id, Transfer(checking, savings), ct, version)));

            Assert.Single(responses, response => response.StatusCode == HttpStatusCode.NoContent);
            Assert.Equal(4, responses.Count(response => response.StatusCode == HttpStatusCode.Conflict));
            Assert.Single((await TransfersApi.ReadAsync(browser, savings, ct)).Transactions);
        }
    }

    [Fact]
    public async Task Neither_the_edit_nor_the_other_side_is_saved_if_one_of_them_cannot_be()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var checking = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
            var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);
            var id = await TransactionsApi.RecordAsync(browser, checking, "Coffee", -350, Recorded, ct);
            var before = await TransactionsApi.ReadTransactionAsync(browser, id, ct);
            await using var db = await Database.OpenAsync(app, ct);
            await db.Database.ExecuteSqlAsync(
                $"""ALTER TABLE "Transactions" ADD CONSTRAINT "OnlyInThisTest" CHECK ("Amount" <> 350)""", ct);
            try
            {
                using var failed = await TransactionsApi.PutAsync(browser, id, Transfer(checking, savings), ct);
                Assert.Equal(HttpStatusCode.InternalServerError, failed.StatusCode);
            }
            finally
            {
                await db.Database.ExecuteSqlAsync(
                    $"""ALTER TABLE "Transactions" DROP CONSTRAINT "OnlyInThisTest" """, CancellationToken.None);
            }

            Assert.True(JsonElement.DeepEquals(before, await TransactionsApi.ReadTransactionAsync(browser, id, ct)));
            Assert.Empty((await TransfersApi.ReadAsync(browser, savings, ct)).Transactions);
        }
    }

    private static object Transfer(Guid accountId, Guid otherAccountId, string date = "2026-12-01", bool accept = false) =>
        new { accountId, otherAccountId, amount = -350, date, title = "Changed", acceptBeforeStart = accept, timeZone = "UTC" };
}
