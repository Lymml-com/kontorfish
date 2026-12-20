using Kontorfish.Api.IntegrationTests.Features.Authentication;

namespace Kontorfish.Api.IntegrationTests.Features.Accounts;

public sealed class GetAccountTests(SharedApp sharedApp)
{
    [Fact]
    public async Task Returns_the_Account_with_this_ID()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            await AccountsApi.CreateAccountAsync(browser, "Savings", ct);
            await AccountsApi.CreateAccountAsync(browser, "Wallet", ct);
            var id = await AccountsApi.FindIdAsync(browser, "Wallet", ct);

            var account = await AccountsApi.ReadAccountAsync(browser, id, ct);

            Assert.Equal(id, account.GetProperty("id").GetGuid());
            Assert.Equal("Wallet", account.GetProperty("name").GetString());
            Assert.Equal("checking", account.GetProperty("type").GetString());
            Assert.Equal("EUR", account.GetProperty("currency").GetString());
        }
    }

    [Fact]
    public async Task An_Account_in_another_Users_Workspace_is_as_unknown_as_one_that_does_not_exist()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, admin) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        var (other, _) = await OtherUser.SignInAsync(app, ct);
        using (admin)
        using (other)
        {
            await AccountsApi.CreateAccountAsync(other, "Other's", ct);
            var othersId = await AccountsApi.FindIdAsync(other, "Other's", ct);

            foreach (var id in (Guid[])[othersId, Guid.NewGuid()])
            {
                using var response = await AccountsApi.GetAccountAsync(admin, id, ct);
                Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            }
        }
    }
}
