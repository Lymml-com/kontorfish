using System.Text.Json;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Authentication;
using Kontorfish.Api.IntegrationTests.Features.RecurringTransactions;

namespace Kontorfish.Api.IntegrationTests.Features.Transactions;

public sealed class ListPayeesTests(SharedApp sharedApp)
{
    [Fact]
    public async Task The_payee_that_was_entered_last_comes_first_whatever_the_dates()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var wallet = await TransactionsApi.CreateAccountAsync(browser, ct);
            var savings = await TransactionsApi.CreateAccountAsync(browser, ct, name: "Savings");
            Assert.Empty(await ListNamesAsync(browser, ct));

            var rewe = await RecordAsync(wallet, "Rewe", "2026-12-20");
            await RecordAsync(savings, "Bakery", "2026-12-24");
            await RecordAsync(wallet, null, "2026-12-24");
            await RecordAsync(wallet, "Landlord", "2026-11-01");
            Assert.Equal(["Landlord", "Bakery", "Rewe"], await ListNamesAsync(browser, ct));

            // Only entering counts, not editing.
            await PayeesApi.SetAsync(browser, rewe, wallet, "Rewe", ct);
            Assert.Equal(["Landlord", "Bakery", "Rewe"], await ListNamesAsync(browser, ct));

            await RecordAsync(savings, "rewe", "2026-10-01");
            Assert.Equal(["Rewe", "Landlord", "Bakery"], await ListNamesAsync(browser, ct));

            // Those that no transaction names come last, but one with both keeps its place.
            foreach (var payee in (string[])["Gym", "Bakery"])
            {
                await RecurringTransactionsApi.SetUpAsync(
                    browser, wallet, RecurringTransactionsApi.Weekly(payee, TransactionsApi.Today.AddDays(1)), ct);
            }

            Assert.Equal(["Rewe", "Landlord", "Bakery", "Gym"], await ListNamesAsync(browser, ct));
        }

        async Task<Guid> RecordAsync(Guid account, string? payee, string date)
        {
            using var response = await TransactionsApi.PostAsync(
                browser, account, new { amount = -100, date, title = "Shopping", payeeName = payee, timeZone = "UTC" }, ct);
            Assert.Equal(HttpStatusCode.Created, response.StatusCode);
            return (await response.Content.ReadFromJsonAsync<JsonElement>(ct)).GetProperty("id").GetGuid();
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

            Assert.Equal(["Rewe"], await ListNamesAsync(admin, ct));
            Assert.Equal(["Doctor"], await ListNamesAsync(other, ct));
            Assert.Equal(["Doctor"], await ListNamesAsync(other, ct, othersWorkspace));

            // Not even an Admin, and the same answer as for a Workspace that doesn't exist.
            foreach (var workspace in (Guid[])[othersWorkspace, Guid.NewGuid()])
            {
                using var response = await GetAsync(admin, ct, workspace);
                Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            }
        }
    }

    private static Task<HttpResponseMessage> GetAsync(HttpClient browser, CancellationToken ct, Guid? workspaceId = null) =>
        browser.GetAsync(
            new Uri(workspaceId is null ? "/api/payees" : $"/api/payees?workspaceId={workspaceId}", UriKind.Relative), ct);

    private static async Task<List<string?>> ListNamesAsync(HttpClient browser, CancellationToken ct, Guid? workspaceId = null)
    {
        using var response = await GetAsync(browser, ct, workspaceId);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>(ct);
        return [.. body.GetProperty("payees").EnumerateArray().Select(payee => PayeesApi.IdAndNameOf(payee).Name)];
    }
}
