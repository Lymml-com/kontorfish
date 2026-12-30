using System.Globalization;
using System.Text.Json;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Authentication;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.IntegrationTests.Features.Transactions;

/// <summary>Correcting, deleting and adding the starting balance of an existing Account.</summary>
public sealed class StartingBalanceTests(SharedApp sharedApp)
{
    private static readonly object Valid = new { amount = 1, date = "2026-12-01", timeZone = "UTC" };

    [Fact]
    public async Task Its_amount_and_date_can_be_corrected_and_the_moment_of_entry_stays()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct, startingBalance: 10_000);
            await TransactionsApi.RecordAsync(
                browser, account, "Groceries", -1_250, new DateOnly(2026, 12, 1), ct, acceptBeforeStart: true);
            await using var db = await Database.OpenAsync(app, ct);
            var before = await db.Transactions.AsNoTracking().SingleAsync(transaction => transaction.Title == null, ct);

            using var saved = await TransactionsApi.EditStartingBalanceAsync(
                browser, account, new { amount = -20_000, date = "2026-11-30", timeZone = "Asia/Tokyo" }, ct);

            Assert.Equal(HttpStatusCode.NoContent, saved.StatusCode);
            using var read = await TransactionsApi.GetStartingBalanceAsync(browser, account, ct);
            Assert.Equal(HttpStatusCode.OK, read.StatusCode);
            var startingBalance = await read.Content.ReadFromJsonAsync<JsonElement>(ct);
            Assert.Equal(
                (account, "Wallet", "EUR"),
                (startingBalance.GetProperty("account").GetProperty("id").GetGuid(),
                    startingBalance.GetProperty("account").GetProperty("name").GetString(),
                    startingBalance.GetProperty("account").GetProperty("currency").GetString()));
            Assert.Equal((-20_000, "2026-11-30"), Entered(startingBalance));
            Assert.Equal((-21_250, true, 2), await ReadAccountAsync(browser, account, ct));
            var after = await db.Transactions.AsNoTracking().SingleAsync(transaction => transaction.Title == null, ct);
            Assert.Equal((before.Id, before.CreatedAt, "UTC"), (after.Id, after.CreatedAt, after.TimeZone));
        }
    }

    [Fact]
    public async Task It_can_be_read_like_every_other_transaction_and_says_what_it_is()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct, startingBalance: -500);
            var groceries = await TransactionsApi.RecordAsync(browser, account, "Groceries", -1_250, TransactionsApi.Today, ct);
            var id = await ReadIdAsync(browser, account, ct);

            var opening = await TransactionsApi.ReadTransactionAsync(browser, id, ct);

            Assert.Equal(("opening", id), (opening.GetProperty("type").GetString(), opening.GetProperty("id").GetGuid()));
            Assert.Equal((-500, TransactionsApi.Today.ToString("O", CultureInfo.InvariantCulture)), Entered(opening));
            Assert.Equal(
                (account, "Wallet", "EUR"),
                (opening.GetProperty("account").GetProperty("id").GetGuid(),
                    opening.GetProperty("account").GetProperty("name").GetString(),
                    opening.GetProperty("account").GetProperty("currency").GetString()));
            foreach (var name in (string[])["title", "payee", "otherAccount", "otherSide", "description", "recurringTransaction", "otherVersion"])
            {
                Assert.Equal(JsonValueKind.Null, opening.GetProperty(name).ValueKind);
            }

            var ordinary = await TransactionsApi.ReadTransactionAsync(browser, groceries, ct);
            Assert.Equal("ordinary", ordinary.GetProperty("type").GetString());

            // Its version is the one that the endpoints for the starting balance need.
            using var deleted = await TransactionsApi.DeleteStartingBalanceAsync(
                browser, account, ct, opening.GetProperty("version").GetUInt32());
            Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
            using var gone = await TransactionsApi.GetTransactionAsync(browser, id, ct);
            Assert.Equal(HttpStatusCode.NotFound, gone.StatusCode);
        }
    }

    [Fact]
    public async Task Without_it_the_Account_starts_at_zero_until_one_is_added()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct, startingBalance: 10_000);
            await TransactionsApi.RecordAsync(
                browser, account, "Groceries", -1_250, new DateOnly(2026, 12, 1), ct, acceptBeforeStart: true);

            using var deleted = await TransactionsApi.DeleteStartingBalanceAsync(browser, account, ct);

            Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
            Assert.Equal((-1_250, false, 1), await ReadAccountAsync(browser, account, ct));
            using var read = await TransactionsApi.GetStartingBalanceAsync(browser, account, ct);
            using var edited = await TransactionsApi.EditStartingBalanceAsync(browser, account, Valid, ct);
            using var again = await TransactionsApi.DeleteStartingBalanceAsync(browser, account, ct);
            Assert.Equal(
                [HttpStatusCode.NotFound, HttpStatusCode.NotFound, HttpStatusCode.NotFound],
                [read.StatusCode, edited.StatusCode, again.StatusCode]);

            using var added = await TransactionsApi.AddStartingBalanceAsync(
                browser, account, new { amount = 500, date = "1900-01-01", timeZone = "UTC" }, ct);

            Assert.Equal(HttpStatusCode.Created, added.StatusCode);
            Assert.Equal((-750, true, 2), await ReadAccountAsync(browser, account, ct));
            var opening = (await TransactionsApi.ReadAsync(browser, account, ct)).Transactions[^1];
            Assert.Equal("opening", opening.GetProperty("type").GetString());
            Assert.Equal((500, "1900-01-01"), Entered(opening));
        }
    }

    [Fact]
    public async Task An_Account_has_at_most_one_also_if_several_are_added_at_the_same_time()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);

            var responses = await Task.WhenAll(
                Enumerable.Range(0, 5).Select(_ => TransactionsApi.AddStartingBalanceAsync(browser, account, Valid, ct)));

            Assert.Single(responses, response => response.StatusCode == HttpStatusCode.Created);
            foreach (var rejected in responses.Where(response => response.StatusCode != HttpStatusCode.Created))
            {
                Assert.Equal(["# startingBalance.exists {}"], await InputErrors.ReadAsync(rejected, ct));
            }

            Assert.Equal((1, true, 1), await ReadAccountAsync(browser, account, ct));
        }
    }

    [Fact]
    public async Task Invalid_input_is_rejected_when_adding_and_when_correcting()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var without = await TransactionsApi.CreateAccountAsync(browser, ct);
            var with = await TransactionsApi.CreateAccountAsync(browser, ct, startingBalance: 500, name: "Other");
            (object Input, string[] Errors)[] invalid =
            [
                (new { }, ["#/amount amount.missing {}", "#/date date.missing {}", "#/timeZone timeZone.unknown {}"]),
                (new { amount = 0, date = "0226-12-31", timeZone = "UTC" },
                    ["#/amount amount.zero {}", """#/date date.tooEarly {"min":"1900-01-01"}"""]),
                (new { amount = -1_000_000_000_001, date = "2026-12-01", timeZone = "UTC" },
                    ["""#/amount amount.tooLarge {"max":1000000000000,"currency":"EUR"}"""]),
            ];
            foreach (var (input, errors) in invalid)
            {
                using var added = await TransactionsApi.AddStartingBalanceAsync(browser, without, input, ct);
                Assert.Equal(errors, await InputErrors.ReadAsync(added, ct));
                using var edited = await TransactionsApi.EditStartingBalanceAsync(browser, with, input, ct);
                Assert.Equal(errors, await InputErrors.ReadAsync(edited, ct));
            }

            // Two days ahead is after today in every time zone.
            var upcoming = new { amount = 1, date = TransactionsApi.Today.AddDays(2), timeZone = "Pacific/Kiritimati" };
            using var addedAhead = await TransactionsApi.AddStartingBalanceAsync(browser, without, upcoming, ct);
            Assert.StartsWith("#/date date.tooLate", Assert.Single(await InputErrors.ReadAsync(addedAhead, ct)), StringComparison.Ordinal);
            using var movedAhead = await TransactionsApi.EditStartingBalanceAsync(browser, with, upcoming, ct);
            Assert.StartsWith("#/date date.tooLate", Assert.Single(await InputErrors.ReadAsync(movedAhead, ct)), StringComparison.Ordinal);

            Assert.Equal((0, false, 0), await ReadAccountAsync(browser, without, ct));
            Assert.Equal((500, true, 1), await ReadAccountAsync(browser, with, ct));
        }
    }

    [Fact]
    public async Task One_that_has_changed_since_it_was_read_is_neither_corrected_nor_deleted()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct, startingBalance: 500);
            var outdated = await TransactionsApi.ReadStartingBalanceVersionAsync(browser, account, ct);
            using var saved = await TransactionsApi.EditStartingBalanceAsync(browser, account, Valid, ct, outdated);
            Assert.Equal(HttpStatusCode.NoContent, saved.StatusCode);

            await AssertOutdatedAsync(1);

            // One that was added anew is another one, too.
            using var deleted = await TransactionsApi.DeleteStartingBalanceAsync(browser, account, ct);
            Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
            using var added = await TransactionsApi.AddStartingBalanceAsync(
                browser, account, new { amount = 700, date = "2026-12-01", timeZone = "UTC" }, ct);
            Assert.Equal(HttpStatusCode.Created, added.StatusCode);
            await AssertOutdatedAsync(700);

            async Task AssertOutdatedAsync(long amount)
            {
                foreach (var input in (object[])[new { amount = 900, date = "2026-11-30", timeZone = "UTC" }, new { }])
                {
                    using var edited = await TransactionsApi.EditStartingBalanceAsync(browser, account, input, ct, outdated);
                    Assert.Equal(HttpStatusCode.Conflict, edited.StatusCode);
                }

                using var rejected = await TransactionsApi.DeleteStartingBalanceAsync(browser, account, ct, outdated);
                Assert.Equal(HttpStatusCode.Conflict, rejected.StatusCode);
                Assert.Equal((amount, true, 1), await ReadAccountAsync(browser, account, ct));
            }
        }
    }

    [Fact]
    public async Task A_correction_and_a_deletion_that_wait_for_another_change_are_rejected()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct, startingBalance: 500);
            var version = await TransactionsApi.ReadStartingBalanceVersionAsync(browser, account, ct);

            await using var db = await Database.OpenAsync(app, ct);
            await using var changing = await db.Database.BeginTransactionAsync(ct);
            await db.Transactions.Where(t => t.AccountId == account).ExecuteUpdateAsync(update => update.SetProperty(t => t.Amount, 700), ct);
            var editing = TransactionsApi.EditStartingBalanceAsync(browser, account, Valid, ct, version);
            var deleting = TransactionsApi.DeleteStartingBalanceAsync(browser, account, ct, version);
            await Task.Delay(TimeSpan.FromMilliseconds(500), ct);
            Assert.False(editing.IsCompleted || deleting.IsCompleted);
            await changing.CommitAsync(ct);
            using var edited = await editing;
            using var deleted = await deleting;

            Assert.Equal([HttpStatusCode.Conflict, HttpStatusCode.Conflict], [edited.StatusCode, deleted.StatusCode]);
            Assert.Equal((700, true, 1), await ReadAccountAsync(browser, account, ct));
        }
    }

    [Fact]
    public async Task A_correction_that_waits_for_the_deletion_finds_nothing_and_adds_nothing()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct, startingBalance: 500);
            var version = await TransactionsApi.ReadStartingBalanceVersionAsync(browser, account, ct);

            await using var db = await Database.OpenAsync(app, ct);
            await using var deletion = await db.Database.BeginTransactionAsync(ct);
            await db.Transactions.Where(t => t.AccountId == account).ExecuteDeleteAsync(ct);
            var editing = TransactionsApi.EditStartingBalanceAsync(browser, account, Valid, ct, version);
            await Task.Delay(TimeSpan.FromMilliseconds(500), ct);
            Assert.False(editing.IsCompleted);
            await deletion.CommitAsync(ct);
            using var edited = await editing;

            Assert.Equal(HttpStatusCode.NotFound, edited.StatusCode);
            Assert.Equal((0, false, 0), await ReadAccountAsync(browser, account, ct));
        }
    }

    [Fact]
    public async Task A_request_without_the_version_is_rejected()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct, startingBalance: 500);
            var path = new Uri($"/api/accounts/{account}/starting-balance", UriKind.Relative);

            using var edited = await browser.PutAsJsonAsync(path, Valid, ct);
            using var deleted = await browser.DeleteAsync(path, ct);

            Assert.Equal([HttpStatusCode.BadRequest, HttpStatusCode.BadRequest], [edited.StatusCode, deleted.StatusCode]);
            Assert.Equal((500, true, 1), await ReadAccountAsync(browser, account, ct));
        }
    }

    [Fact]
    public async Task One_out_of_reach_is_as_unknown_as_one_that_does_not_exist()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, admin) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        var (other, _) = await OtherUser.SignInAsync(app, ct);
        using (admin)
        using (other)
        {
            var with = await TransactionsApi.CreateAccountAsync(other, ct, startingBalance: 500);
            var without = await TransactionsApi.CreateAccountAsync(other, ct, name: "Other");

            foreach (var account in (Guid[])[with, without, Guid.NewGuid()])
            {
                using var read = await TransactionsApi.GetStartingBalanceAsync(admin, account, ct);
                Assert.Equal(HttpStatusCode.NotFound, read.StatusCode);
                // Invalid input gets no other answer, so that nobody learns what exists.
                foreach (var input in (object[])[Valid, new { }])
                {
                    using var added = await TransactionsApi.AddStartingBalanceAsync(admin, account, input, ct);
                    Assert.Equal(HttpStatusCode.NotFound, added.StatusCode);
                    using var edited = await TransactionsApi.EditStartingBalanceAsync(admin, account, input, ct);
                    Assert.Equal(HttpStatusCode.NotFound, edited.StatusCode);
                }

                using var deleted = await TransactionsApi.DeleteStartingBalanceAsync(admin, account, ct);
                Assert.Equal(HttpStatusCode.NotFound, deleted.StatusCode);
            }

            using var transaction = await TransactionsApi.GetTransactionAsync(admin, await ReadIdAsync(other, with, ct), ct);
            Assert.Equal(HttpStatusCode.NotFound, transaction.StatusCode);
            Assert.Equal((500, true, 1), await ReadAccountAsync(other, with, ct));
            Assert.Equal((0, false, 0), await ReadAccountAsync(other, without, ct));
        }
    }

    /// <summary>The ID of the opening transaction, which is the last one in the list.</summary>
    private static async Task<Guid> ReadIdAsync(HttpClient browser, Guid account, CancellationToken ct) =>
        (await TransactionsApi.ReadAsync(browser, account, ct)).Transactions[^1].GetProperty("id").GetGuid();

    private static (long Amount, string? Date) Entered(JsonElement startingBalance) =>
        (startingBalance.GetProperty("amount").GetInt64(), startingBalance.GetProperty("date").GetString());

    private static async Task<(long Balance, bool HasStartingBalance, int Transactions)> ReadAccountAsync(
        HttpClient browser, Guid id, CancellationToken ct)
    {
        var (account, transactions) = await TransactionsApi.ReadAsync(browser, id, ct);
        return (account.GetProperty("balance").GetInt64(), account.GetProperty("hasStartingBalance").GetBoolean(), transactions.Count);
    }
}
