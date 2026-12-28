using System.Text.Json;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Authentication;
using Kontorfish.Api.IntegrationTests.Features.Transactions;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.IntegrationTests.Features.RecurringTransactions;

public sealed class CreateRecurringTransactionTests(SharedApp sharedApp)
{
    [Fact]
    public async Task It_is_listed_and_changes_no_balance()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct, startingBalance: 10_000);
            var tomorrow = TransactionsApi.Today.AddDays(1);
            var id = await RecurringTransactionsApi.SetUpAsync(
                browser,
                account,
                new
                {
                    amount = -120_000,
                    title = "  Rent ",
                    payeeName = " Landlord ",
                    description = "Flat\n3",
                    intervalCount = 3,
                    intervalUnit = "months",
                    firstDate = tomorrow,
                    endDate = tomorrow.AddYears(1),
                    timeZone = "Etc/UTC",
                },
                ct);

            Assert.Equal(id, Assert.Single(await RecurringTransactionsApi.ListAsync(browser, ct)).GetProperty("id").GetGuid());
            var shown = Assert.Single(await AccountsApi.ListAccountsAsync(browser, ct));
            Assert.Equal(10_000, shown.GetProperty("balance").GetInt64());
            Assert.Equal(JsonValueKind.Null, shown.GetProperty("projectedBalance").ValueKind);

            await using var db = await Database.OpenAsync(app, ct);
            var stored = Assert.Single(await db.RecurringTransactions.Include(r => r.Payee).ToListAsync(ct));
            Assert.Equal(
                ("Rent", "Landlord", "Flat\n3", tomorrow.AddYears(1)), (stored.Title, stored.Payee?.Name, stored.Description, stored.EndDate));
            Assert.Equal(
                (3, IntervalUnit.Months, tomorrow, tomorrow.Day, "Etc/UTC"),
                (stored.IntervalCount, stored.IntervalUnit, stored.NextDate, stored.OriginalDay, stored.TimeZone));
        }
    }

    [Fact]
    public async Task Everything_that_is_wrong_is_reported_at_once()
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
                    "#/title title.missing {}",
                    "#/intervalCount intervalCount.missing {}",
                    "#/intervalUnit intervalUnit.missing {}",
                    "#/firstDate firstDate.missing {}",
                    "#/timeZone timeZone.unknown {}",
                ],
                ct);
            // Midway has the same offset from UTC all year.
            var today = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(-11));
            await AssertRejectedAsync(
                browser,
                account,
                new
                {
                    amount = 1_000_000_000_001,
                    title = new string('a', 101),
                    payeeName = new string('a', 101),
                    description = new string('a', 5_001),
                    intervalCount = 101,
                    intervalUnit = "weeks",
                    firstDate = today.AddDays(-1),
                    endDate = today.AddDays(-2),
                    timeZone = "Pacific/Midway",
                },
                [
                    """#/amount amount.tooLarge {"max":1000000000000,"currency":"EUR"}""",
                    """#/title title.tooLong {"max":100}""",
                    """#/payeeName payee.tooLong {"max":100}""",
                    """#/description description.tooLong {"max":5000}""",
                    """#/intervalCount intervalCount.outOfRange {"min":1,"max":100}""",
                    $$"""#/firstDate firstDate.beforeToday {"min":"{{today:yyyy-MM-dd}}"}""",
                    "#/endDate endDate.beforeFirstDate {}",
                ],
                ct);
            await AssertRejectedAsync(
                browser,
                account,
                new
                {
                    amount = 1,
                    title = "Too late",
                    intervalCount = 1,
                    intervalUnit = "years",
                    firstDate = today.AddYears(10).AddDays(1),
                    timeZone = "Pacific/Midway",
                },
                [$$"""#/firstDate firstDate.tooLate {"max":"{{today.AddYears(10):yyyy-MM-dd}}"}"""],
                ct);
            Assert.Empty(await RecurringTransactionsApi.ListAsync(browser, ct));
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
            var valid = new
            {
                amount = -1,
                title = "Rent",
                intervalCount = 1,
                intervalUnit = "months",
                firstDate = TransactionsApi.Today.AddDays(7),
                timeZone = "UTC",
            };
            var others = await TransactionsApi.CreateAccountAsync(other, ct);

            foreach (var account in (Guid[])[others, Guid.NewGuid()])
            {
                // Invalid input gets no other answer, so that nobody learns what exists.
                foreach (var attempt in (object[])[valid, new { }])
                {
                    using var saved = await RecurringTransactionsApi.PostAsync(admin, account, attempt, ct);
                    Assert.Equal(HttpStatusCode.NotFound, saved.StatusCode);
                }
            }

            Assert.Empty(await RecurringTransactionsApi.ListAsync(admin, ct));
            Assert.Empty(await RecurringTransactionsApi.ListAsync(other, ct));
        }
    }

    private static async Task AssertRejectedAsync(
        HttpClient browser, Guid accountId, object recurringTransaction, string[] errors, CancellationToken ct)
    {
        using var response = await RecurringTransactionsApi.PostAsync(browser, accountId, recurringTransaction, ct);
        Assert.Equal(errors, await InputErrors.ReadAsync(response, ct));
    }
}
