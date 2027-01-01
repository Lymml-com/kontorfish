using System.Text.Json;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Authentication;
using Kontorfish.Api.IntegrationTests.Features.RecurringTransactions;
using Kontorfish.Api.IntegrationTests.Features.Transactions;

namespace Kontorfish.Api.IntegrationTests.Features.Payees;

public sealed class ListPayeesWithMentionsTests(SharedApp sharedApp)
{
    [Fact]
    public async Task Every_payee_has_an_ID_and_the_numbers_of_what_names_it()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var wallet = await TransactionsApi.CreateAccountAsync(browser, ct);
            var savings = await TransactionsApi.CreateAccountAsync(browser, ct, name: "Savings");
            Assert.Empty(await ListAsync(browser, ct));

            await PayeesApi.RecordAsync(browser, wallet, "Rewe", ct);
            await PayeesApi.RecordAsync(browser, savings, "REWE", ct);
            await PayeesApi.RecordAsync(browser, wallet, "Landlord", ct);
            await PayeesApi.RecordAsync(browser, wallet, null, ct);
            foreach (var payee in (string?[])["Landlord", "Gym", "Gym", null])
            {
                await RecurringTransactionsApi.SetUpAsync(
                    browser, wallet, RecurringTransactionsApi.Weekly(payee, TransactionsApi.Today.AddDays(1)), ct);
            }

            var payees = await ListAsync(browser, ct);

            Assert.Equal([("Gym", 0, 2), ("Landlord", 1, 1), ("Rewe", 2, 0)], Mentions(payees));
            Assert.Equal(3, payees.Select(payee => payee.GetProperty("id").GetGuid()).Where(id => id != Guid.Empty).Distinct().Count());
            foreach (var payee in payees)
            {
                Assert.Equal(
                    await PayeesApi.ReadVersionAsync(browser, payee.GetProperty("id").GetGuid(), ct),
                    payee.GetProperty("version").GetUInt32());
            }
        }
    }

    [Fact]
    public async Task A_User_sees_only_the_payees_in_their_own_Workspace()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, admin) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        var (other, othersWorkspace) = await OtherUser.SignInAsync(app, ct);
        using (admin)
        using (other)
        {
            await PayeesApi.RecordAsync(admin, await TransactionsApi.CreateAccountAsync(admin, ct), "Rewe", ct);
            await PayeesApi.RecordAsync(other, await TransactionsApi.CreateAccountAsync(other, ct), "Doctor", ct);

            Assert.Equal([("Rewe", 1, 0)], Mentions(await ListAsync(admin, ct)));
            Assert.Equal([("Doctor", 1, 0)], Mentions(await ListAsync(other, ct, othersWorkspace)));

            // Not even an Admin, and the same answer as for a Workspace that doesn't exist.
            foreach (var workspace in (Guid[])[othersWorkspace, Guid.NewGuid()])
            {
                using var response = await GetAsync(admin, ct, workspace);
                Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            }
        }
    }

    [Fact]
    public async Task Adds_up_what_each_payee_got_and_gave_in_all_Accounts_in_a_period_that_includes_its_first_and_last_day()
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
            await RecordAsync(browser, checking, "Edeka", -7, today.AddDays(-5), ct);
            await RecordAsync(browser, checking, null, -500, today.AddDays(-5), ct);
            await RecurringTransactionsApi.SetUpAsync(
                browser, wallet, RecurringTransactionsApi.Weekly("Gym", today.AddDays(1)), ct);

            await CheckAsync(today.AddDays(-9), today.AddDays(-5), edeka: (7, 0, 1), rewe: (10, 20, 2));
            await CheckAsync(today.AddDays(-4), null, edeka: null, rewe: (40, 0, 1));
            await CheckAsync(null, today.AddDays(-9), edeka: null, rewe: (11, 0, 2));
            await CheckAsync(today, today.AddDays(9), edeka: null, rewe: (40, 0, 1));
            await CheckAsync(today.AddDays(-4), today.AddDays(-1), edeka: null, rewe: null);
            await CheckAsync(null, null, edeka: (7, 0, 1), rewe: (51, 20, 4));

            async Task CheckAsync(DateOnly? from, DateOnly? to, (long, long, int)? edeka, (long, long, int)? rewe)
            {
                var payees = await ListAsync(browser, ct, from: from, to: to);
                Assert.Equal([("Edeka", edeka), ("Gym", null), ("Rewe", rewe)], Counted(payees));
                // Whatever the period, because a merge moves them all.
                Assert.Equal([("Edeka", 1, 0), ("Gym", 0, 1), ("Rewe", 5, 0)], Mentions(payees));
            }
        }
    }

    [Fact]
    public async Task Has_the_unknown_payee_apart_from_the_payees_with_the_same_totals_as_on_its_page()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var today = TransactionsApi.Today;
            var wallet = await TransactionsApi.CreateAccountAsync(browser, ct, startingBalance: 5_000);
            var savings = await TransactionsApi.CreateAccountAsync(browser, ct, startingBalance: -700, name: "Savings");
            await TransfersApi.RecordAsync(browser, wallet, savings, -900, ct, today);
            await RecordAsync(browser, wallet, "Rewe", -7, today, ct);
            Assert.Equal(JsonValueKind.Null, (await ReadUnknownAsync(browser, ct)).ValueKind);

            await RecordAsync(browser, wallet, null, -10, today.AddDays(-9), ct);
            await RecordAsync(browser, savings, null, 20, today.AddDays(-5), ct);
            await RecordAsync(browser, wallet, null, -40, today, ct);
            await RecordAsync(browser, wallet, null, -80, today.AddDays(1), ct);

            await CheckAsync(today.AddDays(-9), today.AddDays(-5), (10, 20, 2));
            await CheckAsync(today.AddDays(-5), null, (40, 20, 2));
            await CheckAsync(null, today.AddDays(-9), (10, 0, 1));
            await CheckAsync(today.AddDays(-4), today.AddDays(-1), null);
            await CheckAsync(null, null, (50, 20, 3));
            Assert.Equal([("Rewe", 1, 0)], Mentions(await ListAsync(browser, ct)));

            async Task CheckAsync(DateOnly? from, DateOnly? to, (long, long, int)? counted)
            {
                var unknown = await ReadUnknownAsync(browser, ct, from: from, to: to);
                Assert.Equal(["totals", "countedTransactions"], unknown.EnumerateObject().Select(property => property.Name));
                Assert.Equal(counted, CountedIn(unknown));
                var overview = await browser.GetFromJsonAsync<JsonElement>(
                    new Uri("/api/payees/unknown/overview" + QueryOf(from: from, to: to), UriKind.Relative), ct);
                Assert.Equal(overview.GetProperty("totals").GetRawText(), unknown.GetProperty("totals").GetRawText());
            }
        }
    }

    [Fact]
    public async Task Has_the_unknown_payee_for_an_upcoming_or_a_recurring_transaction_alone_but_not_for_one_in_another_Workspace()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, admin) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        var (other, othersWorkspace) = await OtherUser.SignInAsync(app, ct);
        using (admin)
        using (other)
        {
            var tomorrow = TransactionsApi.Today.AddDays(1);
            await RecordAsync(other, await TransactionsApi.CreateAccountAsync(other, ct), null, -100, tomorrow, ct);
            Assert.Null(CountedIn(await ReadUnknownAsync(other, ct, othersWorkspace)));
            Assert.Equal(JsonValueKind.Null, (await ReadUnknownAsync(admin, ct)).ValueKind);

            await RecurringTransactionsApi.SetUpAsync(
                admin,
                await TransactionsApi.CreateAccountAsync(admin, ct),
                RecurringTransactionsApi.Weekly((string?)null, tomorrow),
                ct);

            Assert.Null(CountedIn(await ReadUnknownAsync(admin, ct)));
            Assert.Empty(await ListAsync(admin, ct));
        }
    }

    [Fact]
    public async Task Counts_up_to_today_in_the_time_zone_of_the_request()
    {
        // Both have the same offset from UTC all year. Midway is 25 hours behind, so the two are never on the same day.
        const string kiritimati = "Pacific/Kiritimati";
        const string midway = "Pacific/Midway";
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var today = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(14));
            await RecordAsync(browser, await TransactionsApi.CreateAccountAsync(browser, ct), "Rewe", -40, today, ct);

            Assert.Equal([("Rewe", (40, 0, 1))], Counted(await ListAsync(browser, ct, timeZone: kiritimati)));
            Assert.Equal([("Rewe", null)], Counted(await ListAsync(browser, ct, timeZone: midway)));
        }
    }

    [Fact]
    public async Task Rejects_a_period_that_ends_before_it_starts()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (from, to) = (new DateOnly(2026, 12, 2), new DateOnly(2026, 12, 1));

            using var response = await GetAsync(browser, ct, from: from, to: to);
            Assert.Equal(["#/to period.endBeforeStart {}"], await InputErrors.ReadAsync(response, ct));

            using var outOfReach = await GetAsync(browser, ct, Guid.NewGuid(), from, to);
            Assert.Equal(HttpStatusCode.NotFound, outOfReach.StatusCode);
        }
    }

    private static async Task RecordAsync(
        HttpClient browser, Guid account, string? payee, long amount, DateOnly date, CancellationToken ct)
    {
        using var response = await TransactionsApi.PostAsync(
            browser, account, new { amount, date, title = "Shopping", payeeName = payee, timeZone = "UTC", acceptBeforeStart = true }, ct);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
    }

    private static Task<HttpResponseMessage> GetAsync(
        HttpClient browser,
        CancellationToken ct,
        Guid? workspaceId = null,
        DateOnly? from = null,
        DateOnly? to = null,
        string timeZone = "UTC") =>
        browser.GetAsync(new Uri("/api/payees/with-mentions" + QueryOf(workspaceId, from, to, timeZone), UriKind.Relative), ct);

    private static string QueryOf(
        Guid? workspaceId = null, DateOnly? from = null, DateOnly? to = null, string timeZone = "UTC") =>
        $"?timeZone={Uri.EscapeDataString(timeZone)}"
        + (workspaceId is null ? "" : $"&workspaceId={workspaceId}")
        + (from is null ? "" : $"&from={from:yyyy-MM-dd}")
        + (to is null ? "" : $"&to={to:yyyy-MM-dd}");

    private static async Task<List<JsonElement>> ListAsync(
        HttpClient browser,
        CancellationToken ct,
        Guid? workspaceId = null,
        DateOnly? from = null,
        DateOnly? to = null,
        string timeZone = "UTC")
    {
        var answer = await ReadAsync(browser, ct, workspaceId, from, to, timeZone);
        return [.. answer.GetProperty("payees").EnumerateArray()];
    }

    private static async Task<JsonElement> ReadUnknownAsync(
        HttpClient browser, CancellationToken ct, Guid? workspaceId = null, DateOnly? from = null, DateOnly? to = null) =>
        (await ReadAsync(browser, ct, workspaceId, from, to)).GetProperty("unknownPayee");

    private static async Task<JsonElement> ReadAsync(
        HttpClient browser,
        CancellationToken ct,
        Guid? workspaceId = null,
        DateOnly? from = null,
        DateOnly? to = null,
        string timeZone = "UTC")
    {
        using var response = await GetAsync(browser, ct, workspaceId, from, to, timeZone);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.Content.ReadFromJsonAsync<JsonElement>(ct);
    }

    /// <summary>The names and numbers by name, because the API promises no order.</summary>
    private static IEnumerable<(string?, int, int)> Mentions(IEnumerable<JsonElement> payees) => payees
        .Select(payee => (
            Name: payee.GetProperty("name").GetString(),
            payee.GetProperty("transactionCount").GetInt32(),
            payee.GetProperty("recurringTransactionCount").GetInt32()))
        .OrderBy(payee => payee.Name, StringComparer.Ordinal);

    /// <summary>The names, by name, with the expenses, the income and how many transactions they count, if any does.</summary>
    private static IEnumerable<(string?, (long, long, int)?)> Counted(IEnumerable<JsonElement> payees) => payees
        .Select(payee => (Name: payee.GetProperty("name").GetString(), CountedIn(payee)))
        .OrderBy(payee => payee.Name, StringComparer.Ordinal);

    /// <summary>The expenses, the income and how many transactions they count, or <c>null</c> if none does.</summary>
    private static (long, long, int)? CountedIn(JsonElement payee)
    {
        var count = payee.GetProperty("countedTransactions").GetInt32();
        var totals = payee.GetProperty("totals").EnumerateArray().ToList();
        if (count == 0)
        {
            Assert.Empty(totals);
            return null;
        }

        var total = Assert.Single(totals);
        Assert.Equal("EUR", total.GetProperty("currency").GetString());
        return (total.GetProperty("expenses").GetInt64(), total.GetProperty("income").GetInt64(), count);
    }
}
