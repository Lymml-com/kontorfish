using System.Text.Json;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Authentication;
using Kontorfish.Api.IntegrationTests.Features.Transactions;

namespace Kontorfish.Api.IntegrationTests.Features.Payees;

public sealed class PayeeTransactionsTests(SharedApp sharedApp)
{
    private const int PartSize = 50;

    [Theory]
    [InlineData("transactions", "moreTransactions", -1)]
    [InlineData("upcoming", "moreUpcoming", 1)]
    public async Task Loading_every_part_lists_each_transaction_once_in_order_with_its_Account(
        string section, string more, int direction)
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var wallet = await TransactionsApi.CreateAccountAsync(browser, ct);
            var checking = await TransactionsApi.CreateAccountAsync(browser, ct, name: "Checking");
            var day = TransactionsApi.Today.AddDays(direction);
            List<(string?, string?, Guid)> expected = [];
            // More on one day than fit into a part, so that the next one starts in the middle of it.
            for (var i = 1; i <= PartSize + 2; i++)
            {
                var (account, name) = i % 2 == 0 ? (wallet, "Wallet") : (checking, "Checking");
                await RecordAsync(browser, account, $"{i}", day, ct);
                expected.Insert(0, ($"{i}", name, account));
            }

            await RecordAsync(browser, wallet, "Further away", day.AddDays(direction), ct);
            expected.Add(("Further away", "Wallet", wallet));
            var id = await PayeesApi.FindIdAsync(browser, "Rewe", ct);

            var overview = await browser.GetFromJsonAsync<JsonElement>(
                new Uri($"/api/payees/{id}/overview?timeZone=UTC", UriKind.Relative), ct);
            using var response = await GetMoreAsync(browser, id, overview.GetProperty(more).GetString()!, ct);
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            var next = await response.Content.ReadFromJsonAsync<JsonElement>(ct);

            var first = Shown(overview.GetProperty(section));
            Assert.Equal(PartSize, first.Count);
            Assert.Equal(expected, [.. first, .. Shown(next.GetProperty("transactions"))]);
            Assert.Equal(JsonValueKind.Null, next.GetProperty("more").ValueKind);
        }
    }

    [Fact]
    public async Task Further_parts_up_to_today_stay_within_the_period()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var wallet = await TransactionsApi.CreateAccountAsync(browser, ct);
            var today = TransactionsApi.Today;
            await RecordAsync(browser, wallet, "Before the period", today.AddDays(-2), ct);
            await RecordAsync(browser, wallet, "First day", today.AddDays(-1), ct);
            for (var i = 0; i < PartSize; i++)
            {
                await RecordAsync(browser, wallet, "Today", today, ct);
            }

            var id = await PayeesApi.FindIdAsync(browser, "Rewe", ct);
            var period = $"&from={today.AddDays(-1):yyyy-MM-dd}&to={today:yyyy-MM-dd}";
            var overview = await browser.GetFromJsonAsync<JsonElement>(
                new Uri($"/api/payees/{id}/overview?timeZone=UTC{period}", UriKind.Relative), ct);
            var after = overview.GetProperty("moreTransactions").GetString()!;

            using var response = await GetMoreAsync(browser, id, after, ct, period);
            var next = await response.Content.ReadFromJsonAsync<JsonElement>(ct);
            using var backwards = await GetMoreAsync(browser, id, after, ct, "&from=2026-12-02&to=2026-12-01");

            Assert.Equal(["First day"], Shown(next.GetProperty("transactions")).Select(transaction => transaction.Title));
            Assert.Equal(JsonValueKind.Null, next.GetProperty("more").ValueKind);
            Assert.Equal(["#/to period.endBeforeStart {}"], await InputErrors.ReadAsync(backwards, ct));
        }
    }

    [Fact]
    public async Task A_part_of_another_Users_payee_is_not_found_and_an_unknown_position_is_rejected()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, admin) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        var (other, _) = await OtherUser.SignInAsync(app, ct);
        using (admin)
        using (other)
        {
            await PayeesApi.RecordAsync(other, await TransactionsApi.CreateAccountAsync(other, ct), "Doctor", ct);
            var id = await PayeesApi.FindIdAsync(other, "Doctor", ct);

            using var outOfReach = await GetMoreAsync(admin, id, $"t.2099-01-01.n.0.{Guid.Empty:N}", ct);
            using var rejected = await GetMoreAsync(other, id, "nonsense", ct);

            Assert.Equal(HttpStatusCode.NotFound, outOfReach.StatusCode);
            Assert.Equal(["#/after after.invalid {}"], await InputErrors.ReadAsync(rejected, ct));
        }
    }

    private static async Task RecordAsync(HttpClient browser, Guid account, string title, DateOnly date, CancellationToken ct)
    {
        using var response = await TransactionsApi.PostAsync(
            browser, account, new { amount = -1, date, title, payeeName = "Rewe", timeZone = "UTC", acceptBeforeStart = true }, ct);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
    }

    private static Task<HttpResponseMessage> GetMoreAsync(
        HttpClient browser, Guid payee, string after, CancellationToken ct, string period = "") =>
        browser.GetAsync(
            new Uri($"/api/payees/{payee}/transactions/more?after={Uri.EscapeDataString(after)}{period}", UriKind.Relative), ct);

    private static List<(string? Title, string? Account, Guid AccountId)> Shown(JsonElement transactions) =>
    [
        .. transactions.EnumerateArray().Select(transaction => (
            transaction.GetProperty("title").GetString(),
            transaction.GetProperty("account").GetProperty("name").GetString(),
            transaction.GetProperty("account").GetProperty("id").GetGuid())),
    ];
}
