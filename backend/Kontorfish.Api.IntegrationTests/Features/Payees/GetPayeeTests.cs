using System.Text.Json;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Authentication;
using Kontorfish.Api.IntegrationTests.Features.Transactions;

namespace Kontorfish.Api.IntegrationTests.Features.Payees;

public sealed class GetPayeeTests(SharedApp sharedApp)
{
    [Fact]
    public async Task Returns_the_payee_with_this_ID()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            await PayeesApi.RecordAsync(browser, account, "Rewe", ct);
            await PayeesApi.RecordAsync(browser, account, "Edeka", ct);
            var id = await PayeesApi.FindIdAsync(browser, "Rewe", ct);

            using var response = await PayeesApi.GetPayeeAsync(browser, id, ct);

            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            var payee = await response.Content.ReadFromJsonAsync<JsonElement>(ct);
            Assert.Equal((id, "Rewe"), (payee.GetProperty("id").GetGuid(), payee.GetProperty("name").GetString()));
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
                using var response = await PayeesApi.GetPayeeAsync(admin, id, ct);
                Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            }
        }
    }
}
