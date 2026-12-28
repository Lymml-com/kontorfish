using System.Text.Json;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Authentication;
using Kontorfish.Api.IntegrationTests.Features.RecurringTransactions;
using Kontorfish.Api.IntegrationTests.Features.Transactions;

namespace Kontorfish.Api.IntegrationTests.Features.Payees;

public sealed class GetPayeeOverviewTests(SharedApp sharedApp)
{
    // Both have the same offset from UTC all year. Midway is 25 hours behind, so the two are never on the same day.
    private const string Kiritimati = "Pacific/Kiritimati";
    private const string Midway = "Pacific/Midway";

    [Fact]
    public async Task Adds_up_expenses_and_income_in_all_Accounts_up_to_today_in_the_time_zone_of_the_request()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var today = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(14));
            var wallet = await TransactionsApi.CreateAccountAsync(browser, ct);
            var checking = await TransactionsApi.CreateAccountAsync(browser, ct, name: "Checking");
            await RecordAsync(browser, wallet, "Rewe", -1_000, today.AddDays(-400), ct);
            await RecordAsync(browser, checking, "Rewe", -250, today.AddDays(-5), ct);
            await RecordAsync(browser, checking, "Rewe", 300, today.AddDays(-3), ct);
            await RecordAsync(browser, wallet, "Rewe", -40, today, ct);
            await RecordAsync(browser, wallet, "Rewe", -5, today.AddDays(1), ct);
            await RecordAsync(browser, wallet, "Edeka", -7_000, today.AddDays(-5), ct);
            var id = await PayeesApi.FindIdAsync(browser, "Rewe", ct);

            var overview = await ReadAsync(browser, id, Kiritimati, ct);
            Assert.Equal((id, "Rewe"), (overview.GetProperty("id").GetGuid(), overview.GetProperty("name").GetString()));
            Assert.Equal([("EUR", 1_290, 300)], TotalsOf(overview));

            Assert.Equal([-5], AmountsOf(overview, "upcoming"));
            Assert.Equal([-40, 300, -250, -1_000], AmountsOf(overview, "transactions"));

            var inMidway = await ReadAsync(browser, id, Midway, ct);
            Assert.Equal([("EUR", 1_250, 300)], TotalsOf(inMidway));
            Assert.Equal([-40, -5], AmountsOf(inMidway, "upcoming"));
            Assert.Equal([300, -250, -1_000], AmountsOf(inMidway, "transactions"));
        }
    }

    [Fact]
    public async Task There_are_no_totals_for_a_payee_that_only_a_recurring_transaction_names()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            await RecurringTransactionsApi.SetUpAsync(
                browser,
                account,
                new
                {
                    amount = -3_000,
                    title = "Membership",
                    payee = "Gym",
                    intervalCount = 1,
                    intervalUnit = "months",
                    firstDate = TransactionsApi.Today.AddDays(7),
                    timeZone = "UTC",
                },
                ct);

            var overview = await ReadAsync(browser, await PayeesApi.FindIdAsync(browser, "Gym", ct), "UTC", ct);

            Assert.Equal("Gym", overview.GetProperty("name").GetString());
            Assert.Empty(TotalsOf(overview));
        }
    }

    [Fact]
    public async Task A_payee_in_another_Users_Workspace_is_as_unknown_as_one_that_does_not_exist()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, admin) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        var (other, _) = await OtherUser.SignInAsync(app, ct);
        using (admin)
        using (other)
        {
            await PayeesApi.RecordAsync(other, await TransactionsApi.CreateAccountAsync(other, ct), "Doctor", ct);
            var othersId = await PayeesApi.FindIdAsync(other, "Doctor", ct);

            foreach (var id in (Guid[])[othersId, Guid.NewGuid()])
            {
                using var response = await GetAsync(admin, id, "UTC", ct);
                Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            }
        }
    }

    private static async Task RecordAsync(
        HttpClient browser, Guid account, string payee, long amount, DateOnly date, CancellationToken ct)
    {
        using var response = await TransactionsApi.PostAsync(
            browser, account, new { amount, date, title = "Shopping", payee, timeZone = "UTC", acceptBeforeStart = true }, ct);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
    }

    private static Task<HttpResponseMessage> GetAsync(HttpClient browser, Guid id, string timeZone, CancellationToken ct) =>
        browser.GetAsync(new Uri($"/api/payees/{id}/overview?timeZone={Uri.EscapeDataString(timeZone)}", UriKind.Relative), ct);

    private static async Task<JsonElement> ReadAsync(HttpClient browser, Guid id, string timeZone, CancellationToken ct)
    {
        using var response = await GetAsync(browser, id, timeZone, ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.Content.ReadFromJsonAsync<JsonElement>(ct);
    }

    private static List<(string? Currency, long Expenses, long Income)> TotalsOf(JsonElement overview) =>
    [
        .. overview.GetProperty("totals").EnumerateArray().Select(total => (
            total.GetProperty("currency").GetString(),
            total.GetProperty("expenses").GetInt64(),
            total.GetProperty("income").GetInt64())),
    ];

    private static List<long> AmountsOf(JsonElement overview, string section) =>
        [.. overview.GetProperty(section).EnumerateArray().Select(transaction => transaction.GetProperty("amount").GetInt64())];
}
