using System.Text.Json;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Authentication;
using Kontorfish.Api.IntegrationTests.Features.RecurringTransactions;
using Kontorfish.Api.IntegrationTests.Features.Transactions;

namespace Kontorfish.Api.IntegrationTests.Features.Payees;

public sealed class UnknownPayeeTests(SharedApp sharedApp)
{
    private const string NoPosition = "t.2099-01-01.n.0.00000000000000000000000000000000";

    [Fact]
    public async Task Has_the_expenses_income_and_recurring_ones_without_a_payee_but_no_transfers_or_starting_balances()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var today = TransactionsApi.Today;
            var wallet = await TransactionsApi.CreateAccountAsync(browser, ct, startingBalance: 5_000);
            var savings = await TransactionsApi.CreateAccountAsync(browser, ct, startingBalance: -700, name: "Savings");
            await TransfersApi.RecordAsync(browser, wallet, savings, -900, ct, today);
            await TransfersApi.RecordAsync(browser, wallet, savings, -900, ct, today.AddDays(1));
            await PayeesApi.RecordAsync(browser, await TransactionsApi.CreateAccountAsync(browser, ct, name: "Checking"), "Rewe", ct);
            await RecurringTransactionsApi.SetUpAsync(
                browser, wallet, RecurringTransactionsApi.Weekly("Landlord", today.AddDays(7)), ct);
            using (var toSavings = await RecurringTransactionsApi.PostAsync(browser, wallet, TransferTo(savings, today.AddDays(7)), ct))
            {
                Assert.Equal(HttpStatusCode.Created, toSavings.StatusCode);
            }

            var nothing = await ReadAsync(browser, ct);
            Assert.False(nothing.GetProperty("exists").GetBoolean());
            Assert.Empty(TotalsOf(nothing));
            foreach (var list in (string[])["transactions", "upcoming", "recurringTransactions"])
            {
                Assert.Equal(0, nothing.GetProperty(list).GetArrayLength());
            }

            await RecordAsync(browser, wallet, -30, today.AddDays(-9), ct);
            await RecordAsync(browser, savings, 40, today, ct);
            await RecordAsync(browser, savings, -50, today.AddDays(1), ct);
            var rent = await RecurringTransactionsApi.SetUpAsync(
                browser, savings, RecurringTransactionsApi.Weekly((string?)null, today.AddDays(7)), ct);

            var overview = await ReadAsync(browser, ct);
            Assert.True(overview.GetProperty("exists").GetBoolean());
            Assert.Equal([("EUR", 30, 40)], TotalsOf(overview));
            Assert.Equal([40, -30], AmountsIn(overview, "transactions"));
            Assert.Equal([-50], AmountsIn(overview, "upcoming"));
            var recurring = Assert.Single(overview.GetProperty("recurringTransactions").EnumerateArray());
            Assert.Equal(rent, recurring.GetProperty("id").GetGuid());
            Assert.Equal("Savings", recurring.GetProperty("account").GetProperty("name").GetString());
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
            await RecordAsync(browser, wallet, -1, today.AddDays(-10), ct);
            await RecordAsync(browser, wallet, -10, today.AddDays(-9), ct);
            await RecordAsync(browser, wallet, 20, today.AddDays(-5), ct);
            await RecordAsync(browser, wallet, -40, today, ct);
            await RecordAsync(browser, wallet, -80, today.AddDays(1), ct);

            await CheckAsync(today.AddDays(-9), today.AddDays(-5), [20, -10], [("EUR", 10, 20)]);
            await CheckAsync(today.AddDays(-5), null, [-40, 20], [("EUR", 40, 20)]);
            await CheckAsync(null, today.AddDays(-9), [-10, -1], [("EUR", 11, 0)]);
            await CheckAsync(today, today.AddDays(9), [-40], [("EUR", 40, 0)]);
            await CheckAsync(today.AddDays(-4), today.AddDays(-1), [], []);

            async Task CheckAsync(DateOnly? from, DateOnly? to, long[] amounts, (string?, long, long)[] totals)
            {
                var overview = await ReadAsync(browser, ct, PeriodOf(from, to));
                Assert.Equal(amounts, AmountsIn(overview, "transactions"));
                Assert.Equal(totals, TotalsOf(overview));
                Assert.Equal([-80], AmountsIn(overview, "upcoming"));
                Assert.True(overview.GetProperty("exists").GetBoolean());
            }

            var backwards = PeriodOf(today, today.AddDays(-1));
            using var rejected = await GetAsync(browser, ct, backwards);
            using var rejectedPart = await GetMoreAsync(browser, "nonsense", ct, backwards);
            Assert.Equal(["#/to period.endBeforeStart {}"], await InputErrors.ReadAsync(rejected, ct));
            Assert.Equal(
                ["#/after after.invalid {}", "#/to period.endBeforeStart {}"], await InputErrors.ReadAsync(rejectedPart, ct));
        }
    }

    [Fact]
    public async Task Further_parts_stay_within_the_period_and_leave_out_transfers_and_other_payees()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var today = TransactionsApi.Today;
            var wallet = await TransactionsApi.CreateAccountAsync(browser, ct);
            var savings = await TransactionsApi.CreateAccountAsync(browser, ct, name: "Savings");
            await RecordAsync(browser, wallet, -3, today.AddDays(-2), ct);
            await RecordAsync(browser, wallet, -2, today.AddDays(-1), ct);
            await TransfersApi.RecordAsync(browser, wallet, savings, -900, ct, today.AddDays(-1));
            using (var named = await TransactionsApi.PostAsync(
                browser, wallet, new { amount = -900, date = today.AddDays(-1), title = "Named", payeeName = "Rewe", timeZone = "UTC", acceptBeforeStart = true }, ct))
            {
                Assert.Equal(HttpStatusCode.Created, named.StatusCode);
            }

            for (var i = 0; i < 50; i++)
            {
                await RecordAsync(browser, wallet, -1, today, ct);
            }

            var period = PeriodOf(today.AddDays(-1), today);
            var overview = await ReadAsync(browser, ct, period);
            Assert.Equal(50, AmountsIn(overview, "transactions").Count);
            using var response = await GetMoreAsync(browser, overview.GetProperty("moreTransactions").GetString()!, ct, period);

            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            var next = await response.Content.ReadFromJsonAsync<JsonElement>(ct);
            Assert.Equal([-2], AmountsIn(next, "transactions"));
            Assert.Equal(JsonValueKind.Null, next.GetProperty("more").ValueKind);
        }
    }

    [Fact]
    public async Task A_transaction_that_gets_a_payee_leaves_it()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var wallet = await TransactionsApi.CreateAccountAsync(browser, ct);
            var id = await PayeesApi.RecordAsync(browser, wallet, null, ct);
            Assert.Equal([-100], AmountsIn(await ReadAsync(browser, ct), "transactions"));

            await PayeesApi.SetAsync(browser, id, wallet, "Rewe", ct);

            Assert.False((await ReadAsync(browser, ct)).GetProperty("exists").GetBoolean());
        }
    }

    [Fact]
    public async Task A_User_reads_only_what_is_in_their_own_Workspace()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, admin) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        var (other, othersWorkspace) = await OtherUser.SignInAsync(app, ct);
        using (admin)
        using (other)
        {
            await PayeesApi.RecordAsync(other, await TransactionsApi.CreateAccountAsync(other, ct), null, ct);

            Assert.False((await ReadAsync(admin, ct)).GetProperty("exists").GetBoolean());
            Assert.Equal([-100], AmountsIn(await ReadAsync(other, ct, $"&workspaceId={othersWorkspace}"), "transactions"));

            // Not even an Admin, and the same answer as for a Workspace that doesn't exist.
            foreach (var workspace in (Guid[])[othersWorkspace, Guid.NewGuid()])
            {
                using var overview = await GetAsync(admin, ct, $"&workspaceId={workspace}");
                using var part = await GetMoreAsync(admin, NoPosition, ct, $"&workspaceId={workspace}");
                Assert.Equal(HttpStatusCode.NotFound, overview.StatusCode);
                Assert.Equal(HttpStatusCode.NotFound, part.StatusCode);
            }
        }
    }

    [Fact]
    public async Task Can_not_be_renamed_or_merged()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var wallet = await TransactionsApi.CreateAccountAsync(browser, ct);
            await PayeesApi.RecordAsync(browser, wallet, null, ct);
            await PayeesApi.RecordAsync(browser, wallet, "Rewe", ct);
            var rewe = await PayeesApi.FindIdAsync(browser, "Rewe", ct);
            var version = await PayeesApi.ReadVersionAsync(browser, rewe, ct);

            using var renamed = await browser.PutAsJsonAsync("/api/payees/unknown", new { name = "Nobody", version = 0 }, ct);
            using var merged = await browser.PostAsJsonAsync(
                "/api/payees/unknown/merge", new { keptPayeeId = rewe, version = 0, keptVersion = version }, ct);
            using var mergedInto = await browser.PostAsJsonAsync(
                $"/api/payees/{rewe}/merge", new { keptPayeeId = "unknown", version, keptVersion = 0 }, ct);

            Assert.Equal(HttpStatusCode.NotFound, renamed.StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, merged.StatusCode);
            Assert.Equal(HttpStatusCode.BadRequest, mergedInto.StatusCode);
            Assert.Equal([("Rewe", 1, 0)], await PayeesApi.ListWithMentionsAsync(browser, ct));
            Assert.Equal([-100], AmountsIn(await ReadAsync(browser, ct), "transactions"));
        }
    }

    private static object TransferTo(Guid otherAccountId, DateOnly firstDate) => new
    {
        amount = -900,
        title = "Savings plan",
        otherAccountId,
        intervalCount = 1,
        intervalUnit = "months",
        firstDate,
        timeZone = "UTC",
    };

    private static Task<Guid> RecordAsync(HttpClient browser, Guid account, long amount, DateOnly date, CancellationToken ct) =>
        TransactionsApi.RecordAsync(browser, account, "Shopping", amount, date, ct, acceptBeforeStart: true);

    private static string PeriodOf(DateOnly? from, DateOnly? to) =>
        (from is null ? "" : $"&from={from:yyyy-MM-dd}") + (to is null ? "" : $"&to={to:yyyy-MM-dd}");

    private static Task<HttpResponseMessage> GetAsync(HttpClient browser, CancellationToken ct, string query = "") =>
        browser.GetAsync(new Uri($"/api/payees/unknown/overview?timeZone=UTC{query}", UriKind.Relative), ct);

    private static async Task<JsonElement> ReadAsync(HttpClient browser, CancellationToken ct, string query = "")
    {
        using var response = await GetAsync(browser, ct, query);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.Content.ReadFromJsonAsync<JsonElement>(ct);
    }

    private static Task<HttpResponseMessage> GetMoreAsync(
        HttpClient browser, string after, CancellationToken ct, string query = "") =>
        browser.GetAsync(
            new Uri($"/api/payees/unknown/transactions/more?after={Uri.EscapeDataString(after)}{query}", UriKind.Relative), ct);

    private static List<(string? Currency, long Expenses, long Income)> TotalsOf(JsonElement overview) =>
    [
        .. overview.GetProperty("totals").EnumerateArray().Select(total => (
            total.GetProperty("currency").GetString(),
            total.GetProperty("expenses").GetInt64(),
            total.GetProperty("income").GetInt64())),
    ];

    private static List<long> AmountsIn(JsonElement answer, string section) =>
        [.. answer.GetProperty(section).EnumerateArray().Select(transaction => transaction.GetProperty("amount").GetInt64())];
}
