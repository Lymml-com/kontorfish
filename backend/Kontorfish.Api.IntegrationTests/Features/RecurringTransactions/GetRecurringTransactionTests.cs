using System.Text.Json;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Authentication;
using Kontorfish.Api.IntegrationTests.Features.Transactions;

namespace Kontorfish.Api.IntegrationTests.Features.RecurringTransactions;

public sealed class GetRecurringTransactionTests(SharedApp sharedApp)
{
    [Fact]
    public async Task Returns_the_one_with_this_ID()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var next = TransactionsApi.Today.AddDays(7);
            await SetUpAsync(browser, account, "Salary", next.AddDays(1), ct);
            var id = await SetUpAsync(browser, account, "Rent", next, ct);

            var rent = await RecurringTransactionsApi.ReadAsync(browser, id, ct);

            Assert.Equal(id, rent.GetProperty("id").GetGuid());
            Assert.Equal(account, rent.GetProperty("account").GetProperty("id").GetGuid());
            Assert.Equal("Rent", rent.GetProperty("title").GetString());
            Assert.Equal($"{next:yyyy-MM-dd}", rent.GetProperty("nextDate").GetString());
            Assert.Equal(next.Day, rent.GetProperty("originalDay").GetInt32());
            Assert.Equal(JsonValueKind.Null, rent.GetProperty("endDate").ValueKind);
        }
    }

    [Fact]
    public async Task One_in_another_Users_Workspace_is_as_unknown_as_one_that_does_not_exist()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, admin) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        var (other, _) = await OtherUser.SignInAsync(app, ct);
        using (admin)
        using (other)
        {
            var account = await TransactionsApi.CreateAccountAsync(other, ct);
            var others = await SetUpAsync(other, account, "Private", TransactionsApi.Today.AddDays(7), ct);

            foreach (var id in (Guid[])[others, Guid.NewGuid()])
            {
                using var response = await RecurringTransactionsApi.GetAsync(admin, id, ct);
                Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            }
        }
    }

    private static Task<Guid> SetUpAsync(
        HttpClient browser, Guid account, string title, DateOnly firstDate, CancellationToken ct) =>
        RecurringTransactionsApi.SetUpAsync(
            browser,
            account,
            new { amount = -1_000, title, intervalCount = 1, intervalUnit = "months", firstDate, timeZone = "Etc/UTC" },
            ct);
}
