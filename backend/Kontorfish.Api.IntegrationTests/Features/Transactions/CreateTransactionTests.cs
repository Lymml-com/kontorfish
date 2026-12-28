using System.Text.Json;
using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Authentication;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.IntegrationTests.Features.Transactions;

public sealed class CreateTransactionTests(SharedApp sharedApp)
{
    [Fact]
    public async Task Expenses_and_income_count_towards_the_balance_everywhere()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct, startingBalance: 10_000);
            using var expense = await TransactionsApi.PostAsync(
                browser,
                account,
                new
                {
                    amount = -1_250,
                    date = "2026-12-01",
                    title = "  Groceries ",
                    payeeName = " Corner shop  ",
                    description = "Bread\nand cheese",
                    timeZone = "UTC",
                    acceptBeforeStart = true,
                },
                ct);
            Assert.Equal(HttpStatusCode.Created, expense.StatusCode);
            var id = (await expense.Content.ReadFromJsonAsync<JsonElement>(ct)).GetProperty("id").GetGuid();
            await TransactionsApi.RecordAsync(
                browser, account, "Salary", 300_000, new DateOnly(2026, 12, 2), ct, acceptBeforeStart: true);

            var (shown, transactions) = await TransactionsApi.ReadAsync(browser, account, ct);

            Assert.Equal(308_750, shown.GetProperty("balance").GetInt64());
            Assert.Equal(308_750, Assert.Single(await AccountsApi.ListAccountsAsync(browser, ct)).GetProperty("balance").GetInt64());
            var groceries = transactions.Single(transaction => transaction.GetProperty("id").GetGuid() == id);
            Assert.Equal("ordinary", groceries.GetProperty("type").GetString());
            Assert.Equal("2026-12-01", groceries.GetProperty("date").GetString());
            Assert.Equal(-1_250, groceries.GetProperty("amount").GetInt64());
            Assert.Equal("Groceries", groceries.GetProperty("title").GetString());
            Assert.Equal("Corner shop", PayeesApi.NameIn(groceries));
        }
    }

    [Fact]
    public async Task Everything_that_is_wrong_with_a_transaction_is_reported_at_once()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);

            await AssertRejectedAsync(
                browser,
                account,
                new { },
                [
                    "#/amount amount.missing {}",
                    "#/date date.missing {}",
                    "#/title title.missing {}",
                    "#/timeZone timeZone.unknown {}",
                ],
                ct);
            await AssertRejectedAsync(
                browser,
                account,
                new
                {
                    amount = 1_000_000_000_001,
                    date = "0226-12-31",
                    title = new string('a', 101),
                    payeeName = new string('a', 101),
                    description = new string('a', 5_001),
                    timeZone = "Mars/Olympus_Mons",
                },
                [
                    """#/amount amount.tooLarge {"max":1000000000000,"currency":"EUR"}""",
                    """#/date date.tooEarly {"min":"1900-01-01"}""",
                    """#/title title.tooLong {"max":100}""",
                    """#/payeeName payee.tooLong {"max":100}""",
                    """#/description description.tooLong {"max":5000}""",
                    "#/timeZone timeZone.unknown {}",
                ],
                ct);
            foreach (var amount in (long[])[-1_000_000_000_001, long.MinValue])
            {
                await AssertRejectedAsync(
                    browser,
                    account,
                    new { amount, date = "2026-12-01", title = "Huge", timeZone = "UTC" },
                    ["""#/amount amount.tooLarge {"max":1000000000000,"currency":"EUR"}"""],
                    ct);
            }

            await AssertRejectedAsync(
                browser,
                account,
                new { amount = 0, date = "2026-12-01", title = " \t ", timeZone = "UTC" },
                ["#/amount amount.zero {}", "#/title title.missing {}"],
                ct);
            Assert.Empty((await TransactionsApi.ReadAsync(browser, account, ct)).Transactions);
        }
    }

    [Fact]
    public async Task The_largest_amounts_the_longest_texts_and_the_earliest_day_are_accepted()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            foreach (var amount in (long[])[1_000_000_000_000, -1_000_000_000_000])
            {
                using var response = await TransactionsApi.PostAsync(
                    browser,
                    account,
                    new
                    {
                        amount,
                        date = "1900-01-01",
                        title = $" {new string('t', 100)} ",
                        payeeName = $" {new string('p', 100)} ",
                        description = new string('d', 5_000),
                        timeZone = "UTC",
                    },
                    ct);
                Assert.Equal(HttpStatusCode.Created, response.StatusCode);
            }

            Assert.Equal(2, (await TransactionsApi.ReadAsync(browser, account, ct)).Transactions.Count);
        }
    }

    [Fact]
    public async Task The_day_can_be_up_to_10_years_after_today_in_the_time_zone_of_the_request()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            // Both have the same offset from UTC all year. Midway is 25 hours behind, so the two are never on the same day.
            var inKiritimati = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(14)).AddYears(10);
            var inMidway = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(-11)).AddYears(10);

            using var accepted = await TransactionsApi.PostAsync(
                browser, account, new { amount = 1, date = inKiritimati, title = "Latest", timeZone = "Pacific/Kiritimati" }, ct);
            Assert.Equal(HttpStatusCode.Created, accepted.StatusCode);
            await AssertRejectedAsync(
                browser,
                account,
                new { amount = 1, date = inMidway.AddDays(1), title = "Too late", timeZone = "Pacific/Midway" },
                [$$"""#/date date.tooLate {"max":"{{inMidway:yyyy-MM-dd}}"}"""],
                ct);
        }
    }

    [Fact]
    public async Task The_moment_of_entry_and_the_time_zone_are_stored_apart_from_the_day()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var before = DateTimeOffset.UtcNow;
            using var response = await TransactionsApi.PostAsync(
                browser,
                account,
                new { amount = -5, date = "2026-11-30", title = "Coffee", payeeName = " ", description = " \n ", timeZone = "Asia/Tokyo" },
                ct);
            var after = DateTimeOffset.UtcNow;

            Assert.Equal(HttpStatusCode.Created, response.StatusCode);
            await using var db = await Database.OpenAsync(app, ct);
            var stored = Assert.Single(await db.Transactions.ToListAsync(ct));
            Assert.Equal(
                (TransactionType.Ordinary, new DateOnly(2026, 11, 30), "EUR", "Asia/Tokyo"),
                (stored.Type, stored.Date, stored.Currency, stored.TimeZone));
            // PostgreSQL rounds to microseconds.
            Assert.InRange(stored.CreatedAt, before.AddMilliseconds(-1), after.AddMilliseconds(1));
            // Blank is the same as left out.
            Assert.Equal((null, null), (stored.PayeeId, stored.Description));
        }
    }

    [Fact]
    public async Task An_Account_in_another_Users_Workspace_is_as_unknown_as_one_that_does_not_exist()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, admin) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        var (other, _) = await OtherUser.SignInAsync(app, ct);
        using (admin)
        using (other)
        {
            var others = await TransactionsApi.CreateAccountAsync(other, ct);
            foreach (var account in (Guid[])[others, Guid.NewGuid()])
            {
                using var listed = await TransactionsApi.GetAsync(admin, account, ct);
                Assert.Equal(HttpStatusCode.NotFound, listed.StatusCode);
                // Invalid input gets no other answer, so that nobody learns what exists.
                foreach (var attempt in (object[])[new { amount = 1, date = "2026-12-01", title = "Intruder", timeZone = "UTC" }, new { }])
                {
                    using var saved = await TransactionsApi.PostAsync(admin, account, attempt, ct);
                    Assert.Equal(HttpStatusCode.NotFound, saved.StatusCode);
                }
            }

            Assert.Empty((await TransactionsApi.ReadAsync(other, others, ct)).Transactions);
        }
    }

    private static async Task AssertRejectedAsync(
        HttpClient browser, Guid accountId, object transaction, string[] errors, CancellationToken ct)
    {
        using var response = await TransactionsApi.PostAsync(browser, accountId, transaction, ct);
        Assert.Equal(errors, await InputErrors.ReadAsync(response, ct));
    }
}
