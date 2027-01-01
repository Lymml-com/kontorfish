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
    public async Task Lists_recurring_transactions_including_ended_ones_which_do_not_count_towards_the_totals()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var wallet = await TransactionsApi.CreateAccountAsync(browser, ct);
            var checking = await TransactionsApi.CreateAccountAsync(browser, ct, name: "Checking");
            var nextWeek = TransactionsApi.Today.AddDays(7);
            object Membership(string title, int intervalCount, DateOnly? endDate) => new
            {
                amount = -3_000,
                title,
                payeeName = "Gym",
                intervalCount,
                intervalUnit = "months",
                firstDate = nextWeek,
                nextDate = nextWeek,
                endDate,
                accountId = wallet,
                timeZone = "UTC",
            };
            var ended = await RecurringTransactionsApi.SetUpAsync(browser, wallet, Membership("Sauna", 1, null), ct);
            using (var end = await RecurringTransactionsApi.PutAsync(
                browser, ended, Membership("Sauna", 1, nextWeek.AddDays(-1)), ct))
            {
                Assert.Equal(HttpStatusCode.NoContent, end.StatusCode);
            }

            var active = await RecurringTransactionsApi.SetUpAsync(
                browser, checking, Membership("Membership", 3, nextWeek.AddYears(1)), ct);
            await RecurringTransactionsApi.SetUpAsync(
                browser, wallet, RecurringTransactionsApi.Weekly("Landlord", nextWeek), ct);

            var overview = await ReadAsync(browser, await PayeesApi.FindIdAsync(browser, "Gym", ct), "UTC", ct);

            Assert.Equal("Gym", overview.GetProperty("name").GetString());
            Assert.Empty(TotalsOf(overview));
            var listed = overview.GetProperty("recurringTransactions").EnumerateArray().ToList();
            Assert.Equal(
                [(active, false), (ended, true)],
                listed.Select(recurring => (recurring.GetProperty("id").GetGuid(), recurring.GetProperty("isEnded").GetBoolean())));
            Assert.Equal(checking, listed[0].GetProperty("account").GetProperty("id").GetGuid());
            Assert.Equal("Checking", listed[0].GetProperty("account").GetProperty("name").GetString());
            Assert.Equal("EUR", listed[0].GetProperty("account").GetProperty("currency").GetString());
            Assert.Equal(-3_000, listed[0].GetProperty("amount").GetInt64());
            Assert.Equal("Membership", listed[0].GetProperty("title").GetString());
            Assert.Equal(3, listed[0].GetProperty("intervalCount").GetInt32());
            Assert.Equal("months", listed[0].GetProperty("intervalUnit").GetString());
            Assert.Equal($"{nextWeek:yyyy-MM-dd}", listed[0].GetProperty("nextDate").GetString());
            Assert.Equal($"{nextWeek.AddYears(1):yyyy-MM-dd}", listed[0].GetProperty("endDate").GetString());
        }
    }

    [Fact]
    public async Task Limits_what_has_happened_to_a_period_that_includes_its_first_and_last_day()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var today = TransactionsApi.Today;
            var wallet = await TransactionsApi.CreateAccountAsync(browser, ct);
            var checking = await TransactionsApi.CreateAccountAsync(browser, ct, name: "Checking");
            await RecordAsync(browser, wallet, "Rewe", -1, today.AddDays(-10), ct);
            await RecordAsync(browser, wallet, "Rewe", -10, today.AddDays(-9), ct);
            await RecordAsync(browser, checking, "Rewe", 20, today.AddDays(-5), ct);
            await RecordAsync(browser, wallet, "Rewe", -40, today, ct);
            await RecordAsync(browser, wallet, "Rewe", -80, today.AddDays(1), ct);
            await RecurringTransactionsApi.SetUpAsync(
                browser, wallet, RecurringTransactionsApi.Weekly("Rewe", today.AddDays(30)), ct);
            var id = await PayeesApi.FindIdAsync(browser, "Rewe", ct);

            await CheckAsync(today.AddDays(-9), today.AddDays(-5), [20, -10], [("EUR", 10, 20)]);
            await CheckAsync(today.AddDays(-5), null, [-40, 20], [("EUR", 40, 20)]);
            await CheckAsync(null, today.AddDays(-9), [-10, -1], [("EUR", 11, 0)]);
            await CheckAsync(today, today.AddDays(9), [-40], [("EUR", 40, 0)]);
            await CheckAsync(today.AddDays(-4), today.AddDays(-1), [], []);

            async Task CheckAsync(
                DateOnly? from, DateOnly? to, long[] amounts, (string?, long, long)[] totals)
            {
                var overview = await ReadAsync(browser, id, "UTC", ct, from, to);
                Assert.Equal(amounts, AmountsOf(overview, "transactions"));
                Assert.Equal(totals, TotalsOf(overview));
                Assert.Equal([-80], AmountsOf(overview, "upcoming"));
                Assert.Equal(1, overview.GetProperty("recurringTransactions").GetArrayLength());
            }
        }
    }

    [Fact]
    public async Task Rejects_a_period_that_ends_before_it_starts()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            await PayeesApi.RecordAsync(browser, await TransactionsApi.CreateAccountAsync(browser, ct), "Rewe", ct);
            var id = await PayeesApi.FindIdAsync(browser, "Rewe", ct);

            using var response = await GetAsync(browser, id, "UTC", ct, new DateOnly(2026, 12, 2), new DateOnly(2026, 12, 1));

            Assert.Equal(["#/to period.endBeforeStart {}"], await InputErrors.ReadAsync(response, ct));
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
            browser, account, new { amount, date, title = "Shopping", payeeName = payee, timeZone = "UTC", acceptBeforeStart = true }, ct);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
    }

    private static Task<HttpResponseMessage> GetAsync(
        HttpClient browser, Guid id, string timeZone, CancellationToken ct, DateOnly? from = null, DateOnly? to = null)
    {
        var period = (from is null ? "" : $"&from={from:yyyy-MM-dd}") + (to is null ? "" : $"&to={to:yyyy-MM-dd}");
        return browser.GetAsync(
            new Uri($"/api/payees/{id}/overview?timeZone={Uri.EscapeDataString(timeZone)}{period}", UriKind.Relative), ct);
    }

    private static async Task<JsonElement> ReadAsync(
        HttpClient browser, Guid id, string timeZone, CancellationToken ct, DateOnly? from = null, DateOnly? to = null)
    {
        using var response = await GetAsync(browser, id, timeZone, ct, from, to);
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
