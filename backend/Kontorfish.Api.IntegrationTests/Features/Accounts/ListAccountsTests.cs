using Kontorfish.Api.IntegrationTests.Features.Authentication;

namespace Kontorfish.Api.IntegrationTests.Features.Accounts;

public sealed class ListAccountsTests(SharedApp sharedApp)
{
    [Fact]
    public async Task A_new_User_has_no_Accounts()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            Assert.Empty(await AccountsApi.ListAccountsAsync(browser, ct));
        }
    }

    [Fact]
    public async Task Accounts_are_sorted_by_name_regardless_of_case()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            foreach (var name in (string[])["savings", "Wallet", "Österreich", "checking", "Car"])
            {
                await AccountsApi.CreateAccountAsync(browser, name, ct);
            }

            Assert.Equal(["Car", "checking", "Österreich", "savings", "Wallet"], await AccountsApi.ListNamesAsync(browser, ct));
        }
    }

    [Fact]
    public async Task A_User_sees_only_the_Accounts_in_their_own_Workspace()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, admin) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        var (other, othersWorkspace) = await OtherUser.SignInAsync(app, ct);
        using (admin)
        using (other)
        {
            await AccountsApi.CreateAccountAsync(admin, "Admin's", ct);
            await AccountsApi.CreateAccountAsync(other, "Other's", ct);

            Assert.Equal(["Admin's"], await AccountsApi.ListNamesAsync(admin, ct));
            Assert.Equal(["Other's"], await AccountsApi.ListNamesAsync(other, ct));
            var named = Assert.Single(await AccountsApi.ListAccountsAsync(other, ct, othersWorkspace));
            Assert.Equal("Other's", named.GetProperty("name").GetString());

            // Not even an Admin, and the same answer as for a Workspace that doesn't exist.
            foreach (var workspace in (Guid[])[othersWorkspace, Guid.NewGuid()])
            {
                using var response = await AccountsApi.GetAccountsAsync(admin, ct, workspace);
                Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            }
        }
    }
}
