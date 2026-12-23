using System.Text.Json;
using Kontorfish.Api.IntegrationTests.Features.Accounts;

namespace Kontorfish.Api.IntegrationTests.Features.Transactions;

public sealed class UpcomingTransactionsTests(SharedApp sharedApp)
{
    // Both have the same offset from UTC all year. Midway is 25 hours behind, so the two are never on the same day.
    private const string Kiritimati = "Pacific/Kiritimati";
    private const string Midway = "Pacific/Midway";

    private static DateOnly TodayInKiritimati => DateOnly.FromDateTime(DateTime.UtcNow.AddHours(14));

    [Fact]
    public async Task A_transaction_counts_towards_the_balance_from_its_day_on_in_the_time_zone_of_the_request()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var today = TodayInKiritimati;
            await TransactionsApi.RecordAsync(browser, account, "Salary", 1_000, today.AddDays(-5), ct);
            await TransactionsApi.RecordAsync(browser, account, "Today there", -300, today, ct);
            await AssertBalancesAsync(browser, account, Kiritimati, 700, null, ct);
            await AssertBalancesAsync(browser, account, Midway, 1_000, 700, ct);

            await TransactionsApi.RecordAsync(browser, account, "Next week", -50, today.AddDays(7), ct);
            await AssertBalancesAsync(browser, account, Kiritimati, 700, 650, ct);
            await AssertBalancesAsync(browser, account, Midway, 1_000, 650, ct);
        }
    }

    [Fact]
    public async Task Upcoming_transactions_that_cancel_each_other_out_still_make_a_projected_balance()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            await TransactionsApi.RecordAsync(browser, account, "Out", -50, TodayInKiritimati.AddDays(3), ct);
            await TransactionsApi.RecordAsync(browser, account, "In", 50, TodayInKiritimati.AddDays(4), ct);

            await AssertBalancesAsync(browser, account, "UTC", 0, 0, ct);
        }
    }

    [Fact]
    public async Task Upcoming_transactions_are_listed_apart_with_the_nearest_first()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var today = TodayInKiritimati;
            (string Title, int DaysAhead)[] recorded =
                [("In a month", 30), ("Today", 0), ("Tomorrow, first", 1), ("Yesterday", -1), ("Tomorrow, second", 1), ("Next week", 7)];
            foreach (var (title, daysAhead) in recorded)
            {
                await TransactionsApi.RecordAsync(browser, account, title, 1, today.AddDays(daysAhead), ct);
            }

            var page = await TransactionsApi.ReadPageAsync(browser, account, Kiritimati, ct);
            Assert.Equal(["Tomorrow, second", "Tomorrow, first", "Next week", "In a month"], TitlesOf(page, "upcoming"));
            Assert.Equal(["Today", "Yesterday"], TitlesOf(page, "transactions"));
        }
    }

    [Theory]
    [InlineData("")]
    [InlineData("Mars/Olympus_Mons")]
    [InlineData("+05:00")]
    [InlineData("Europe/Berlin\0")]
    public async Task Today_is_the_day_in_UTC_if_the_time_zone_is_unknown(string timeZone)
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            await TransactionsApi.RecordAsync(browser, account, "Yesterday", 1, TransactionsApi.Today.AddDays(-1), ct);
            await TransactionsApi.RecordAsync(browser, account, "In two days", 10, TransactionsApi.Today.AddDays(2), ct);

            await AssertBalancesAsync(browser, account, timeZone, 1, 11, ct);
        }
    }

    /// <summary>Both the Account's page and the overview have to show them.</summary>
    private static async Task AssertBalancesAsync(
        HttpClient browser, Guid id, string timeZone, long balance, long? projected, CancellationToken ct)
    {
        var page = await TransactionsApi.ReadPageAsync(browser, id, timeZone, ct);
        var listed = Assert.Single(await AccountsApi.ListAccountsInAsync(browser, timeZone, ct));
        foreach (var account in (JsonElement[])[page.GetProperty("account"), listed])
        {
            Assert.Equal(balance, account.GetProperty("balance").GetInt64());
            var shown = account.GetProperty("projectedBalance");
            Assert.Equal(projected, shown.ValueKind == JsonValueKind.Null ? null : shown.GetInt64());
        }
    }

    private static List<string?> TitlesOf(JsonElement page, string section) =>
        [.. page.GetProperty(section).EnumerateArray().Select(transaction => transaction.GetProperty("title").GetString())];
}
