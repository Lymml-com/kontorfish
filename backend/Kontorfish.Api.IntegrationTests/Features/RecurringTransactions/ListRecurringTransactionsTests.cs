using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Authentication;
using Kontorfish.Api.IntegrationTests.Features.Transactions;

namespace Kontorfish.Api.IntegrationTests.Features.RecurringTransactions;

public sealed class ListRecurringTransactionsTests(SharedApp sharedApp)
{
    [Fact]
    public async Task Shows_each_with_its_Account_interval_and_dates()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var tomorrow = TransactionsApi.Today.AddDays(1);
            var id = await RecurringTransactionsApi.SetUpAsync(
                browser,
                account,
                new
                {
                    amount = -120_000,
                    title = "Rent",
                    payee = "Landlord",
                    intervalCount = 3,
                    intervalUnit = "months",
                    firstDate = tomorrow,
                    endDate = tomorrow.AddYears(1),
                    timeZone = "Etc/UTC",
                },
                ct);

            var listed = Assert.Single(await RecurringTransactionsApi.ListAsync(browser, ct));
            Assert.Equal(id, listed.GetProperty("id").GetGuid());
            Assert.Equal(account, listed.GetProperty("account").GetProperty("id").GetGuid());
            Assert.Equal("Wallet", listed.GetProperty("account").GetProperty("name").GetString());
            Assert.Equal("EUR", listed.GetProperty("account").GetProperty("currency").GetString());
            Assert.Equal(-120_000, listed.GetProperty("amount").GetInt64());
            Assert.Equal("Rent", listed.GetProperty("title").GetString());
            Assert.Equal("Landlord", listed.GetProperty("payee").GetString());
            Assert.Equal(3, listed.GetProperty("intervalCount").GetInt32());
            Assert.Equal("months", listed.GetProperty("intervalUnit").GetString());
            Assert.Equal($"{tomorrow:yyyy-MM-dd}", listed.GetProperty("nextDate").GetString());
            Assert.Equal($"{tomorrow.AddYears(1):yyyy-MM-dd}", listed.GetProperty("endDate").GetString());
            Assert.False(listed.GetProperty("isEnded").GetBoolean());
        }
    }

    [Fact]
    public async Task Another_Users_Workspace_is_as_unknown_as_one_that_does_not_exist()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, admin) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        var (other, othersWorkspace) = await OtherUser.SignInAsync(app, ct);
        using (admin)
        using (other)
        {
            var others = await TransactionsApi.CreateAccountAsync(other, ct);
            await SetUpAsync(other, others, "Private", TransactionsApi.Today.AddDays(7), ct);

            foreach (var workspace in (Guid[])[othersWorkspace, Guid.NewGuid()])
            {
                using var response = await RecurringTransactionsApi.GetListAsync(admin, ct, workspace);
                Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            }

            Assert.Empty(await RecurringTransactionsApi.ListAsync(admin, ct));
            Assert.Single(await RecurringTransactionsApi.ListAsync(other, ct, othersWorkspace));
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
