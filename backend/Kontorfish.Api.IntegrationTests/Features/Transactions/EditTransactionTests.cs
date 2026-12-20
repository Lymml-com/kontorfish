using System.Text.Json;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Authentication;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.IntegrationTests.Features.Transactions;

public sealed class EditTransactionTests(SharedApp sharedApp)
{
    [Fact]
    public async Task Everything_but_the_Account_can_be_changed_and_counts_towards_the_balance()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct, startingBalance: 10_000);
            var id = await TransactionsApi.RecordAsync(browser, account, "Groceries", -1_250, new DateOnly(2026, 12, 1), ct);

            using var toIncome = await TransactionsApi.PutAsync(
                browser,
                id,
                new
                {
                    amount = 300,
                    date = "2026-11-30",
                    title = " Refund ",
                    payee = " Corner shop ",
                    description = "Stale\nbread",
                    timeZone = "UTC",
                },
                ct);

            Assert.Equal(HttpStatusCode.NoContent, toIncome.StatusCode);
            var refund = await TransactionsApi.ReadTransactionAsync(browser, id, ct);
            Assert.Equal(id, refund.GetProperty("id").GetGuid());
            Assert.Equal(
                (account, "Wallet", "EUR"),
                (refund.GetProperty("account").GetProperty("id").GetGuid(),
                    refund.GetProperty("account").GetProperty("name").GetString(),
                    refund.GetProperty("account").GetProperty("currency").GetString()));
            Assert.Equal((300, "2026-11-30", "Refund", "Corner shop", "Stale\nbread"), Entered(refund));
            Assert.Equal(10_300, await ReadBalanceAsync(browser, account, ct));

            // What is left out is removed.
            using var toExpense = await TransactionsApi.PutAsync(
                browser, id, new { amount = -300, date = "2026-11-30", title = "Bread", timeZone = "UTC" }, ct);

            Assert.Equal(HttpStatusCode.NoContent, toExpense.StatusCode);
            Assert.Equal(
                (-300, "2026-11-30", "Bread", null, null),
                Entered(await TransactionsApi.ReadTransactionAsync(browser, id, ct)));
            Assert.Equal(9_700, await ReadBalanceAsync(browser, account, ct));
        }
    }

    [Fact]
    public async Task The_moment_of_entry_and_the_time_zone_stay_as_they_were()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var id = await TransactionsApi.RecordAsync(browser, account, "Coffee", -350, new DateOnly(2026, 12, 1), ct);
            await using var db = await Database.OpenAsync(app, ct);
            var before = await db.Transactions.AsNoTracking().SingleAsync(ct);

            using var response = await TransactionsApi.PutAsync(
                browser, id, new { amount = -400, date = "2026-12-02", title = "Tea", timeZone = "Asia/Tokyo" }, ct);

            Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
            var after = await db.Transactions.AsNoTracking().SingleAsync(ct);
            Assert.Equal("Tea", after.Title);
            Assert.Equal((before.CreatedAt, "UTC"), (after.CreatedAt, after.TimeZone));
        }
    }

    [Fact]
    public async Task The_same_rules_apply_as_when_recording_one()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var id = await TransactionsApi.RecordAsync(browser, account, "Coffee", -350, new DateOnly(2026, 12, 1), ct);

            using var missing = await TransactionsApi.PutAsync(browser, id, new { }, ct);
            Assert.Equal(
                ["#/amount amount.missing {}", "#/date date.missing {}", "#/title title.missing {}", "#/timeZone timeZone.unknown {}"],
                await InputErrors.ReadAsync(missing, ct));
            using var invalid = await TransactionsApi.PutAsync(
                browser,
                id,
                new
                {
                    amount = -1_000_000_000_001,
                    date = "0226-12-31",
                    title = new string('a', 101),
                    payee = new string('a', 101),
                    description = new string('a', 5_001),
                    timeZone = "UTC",
                },
                ct);
            Assert.Equal(
                [
                    """#/amount amount.tooLarge {"max":1000000000000,"currency":"EUR"}""",
                    """#/date date.tooEarly {"min":"1900-01-01"}""",
                    """#/title title.tooLong {"max":100}""",
                    """#/payee payee.tooLong {"max":100}""",
                    """#/description description.tooLong {"max":5000}""",
                ],
                await InputErrors.ReadAsync(invalid, ct));

            Assert.Equal(
                (-350, "2026-12-01", "Coffee", null, null),
                Entered(await TransactionsApi.ReadTransactionAsync(browser, id, ct)));
        }
    }

    [Fact]
    public async Task Overlapping_edits_never_mix()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var id = await TransactionsApi.RecordAsync(browser, account, "1", 1, new DateOnly(2026, 12, 1), ct);

            for (var round = 0; round < 10; round++)
            {
                // The first one leaves everything as it was recorded, so it must not count as no change.
                var saved = await Task.WhenAll(Enumerable.Range(1, 5).Select(number => TransactionsApi.PutAsync(
                    browser, id, new { amount = number, date = $"2026-12-0{number}", title = $"{number}", timeZone = "UTC" }, ct)));
                Assert.All(saved, response => Assert.Equal(HttpStatusCode.NoContent, response.StatusCode));

                var (amount, date, title, _, _) = Entered(await TransactionsApi.ReadTransactionAsync(browser, id, ct));
                Assert.Equal(($"2026-12-0{amount}", $"{amount}"), (date, title));
            }
        }
    }

    [Fact]
    public async Task A_transaction_out_of_reach_is_as_unknown_as_one_that_does_not_exist()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, admin) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        var (other, _) = await OtherUser.SignInAsync(app, ct);
        using (admin)
        using (other)
        {
            var others = await TransactionsApi.CreateAccountAsync(other, ct);
            var othersId = await TransactionsApi.RecordAsync(other, others, "Private", -350, new DateOnly(2026, 12, 1), ct);

            foreach (var id in (Guid[])[othersId, Guid.NewGuid()])
            {
                using var read = await TransactionsApi.GetTransactionAsync(admin, id, ct);
                Assert.Equal(HttpStatusCode.NotFound, read.StatusCode);
                // Invalid input gets no other answer, so that nobody learns what exists.
                foreach (var attempt in (object[])[new { amount = 1, date = "2026-12-01", title = "Intruder", timeZone = "UTC" }, new { }])
                {
                    using var saved = await TransactionsApi.PutAsync(admin, id, attempt, ct);
                    Assert.Equal(HttpStatusCode.NotFound, saved.StatusCode);
                }
            }

            Assert.Equal(
                (-350, "2026-12-01", "Private", null, null),
                Entered(await TransactionsApi.ReadTransactionAsync(other, othersId, ct)));
        }
    }

    [Fact]
    public async Task The_opening_transaction_is_not_an_expense_or_income_to_edit()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct, startingBalance: 500);
            var opening = Assert.Single((await TransactionsApi.ReadAsync(browser, account, ct)).Transactions).GetProperty("id").GetGuid();

            using var read = await TransactionsApi.GetTransactionAsync(browser, opening, ct);
            using var saved = await TransactionsApi.PutAsync(
                browser, opening, new { amount = 1, date = "2026-12-01", title = "Not opening", timeZone = "UTC" }, ct);

            Assert.Equal(HttpStatusCode.NotFound, read.StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, saved.StatusCode);
            Assert.Equal(500, await ReadBalanceAsync(browser, account, ct));
        }
    }

    private static (long Amount, string? Date, string? Title, string? Payee, string? Description) Entered(JsonElement transaction) => (
        transaction.GetProperty("amount").GetInt64(),
        transaction.GetProperty("date").GetString(),
        transaction.GetProperty("title").GetString(),
        transaction.GetProperty("payee").GetString(),
        transaction.GetProperty("description").GetString());

    private static async Task<long> ReadBalanceAsync(HttpClient browser, Guid account, CancellationToken ct) =>
        (await TransactionsApi.ReadAsync(browser, account, ct)).Account.GetProperty("balance").GetInt64();
}
