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

    private static Task<HttpResponseMessage> GetAsync(HttpClient browser, CancellationToken ct, Guid? workspaceId = null) =>
        browser.GetAsync(
            new Uri("/api/payees/with-mentions" + (workspaceId is null ? "" : $"?workspaceId={workspaceId}"), UriKind.Relative), ct);

    private static async Task<List<JsonElement>> ListAsync(HttpClient browser, CancellationToken ct, Guid? workspaceId = null)
    {
        using var response = await GetAsync(browser, ct, workspaceId);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return [.. (await response.Content.ReadFromJsonAsync<JsonElement>(ct)).GetProperty("payees").EnumerateArray()];
    }

    /// <summary>The names and numbers by name, because the API promises no order.</summary>
    private static IEnumerable<(string?, int, int)> Mentions(IEnumerable<JsonElement> payees) => payees
        .Select(payee => (
            Name: payee.GetProperty("name").GetString(),
            payee.GetProperty("transactionCount").GetInt32(),
            payee.GetProperty("recurringTransactionCount").GetInt32()))
        .OrderBy(payee => payee.Name, StringComparer.Ordinal);
}
