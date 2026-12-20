using System.Text.Json;
using Kontorfish.Api.IntegrationTests.Features.Authentication;

namespace Kontorfish.Api.IntegrationTests.Features.Accounts;

public sealed class CreateAccountTests(SharedApp sharedApp)
{
    [Theory]
    [InlineData("checking")]
    [InlineData("savings")]
    [InlineData("creditCard")]
    [InlineData("cash")]
    [InlineData("other")]
    public async Task Creates_an_Account_of_every_type_with_its_name_trimmed(string type)
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            using var response = await AccountsApi.PostAccountAsync(browser, new { name = "  My Account ", type, currency = "EUR" }, ct);

            Assert.Equal(HttpStatusCode.Created, response.StatusCode);
            var created = await response.Content.ReadFromJsonAsync<JsonElement>(ct);
            var account = Assert.Single(await AccountsApi.ListAccountsAsync(browser, ct));
            Assert.Equal(created.GetProperty("id").GetGuid(), account.GetProperty("id").GetGuid());
            Assert.Equal("My Account", account.GetProperty("name").GetString());
            Assert.Equal(type, account.GetProperty("type").GetString());
            Assert.Equal("EUR", account.GetProperty("currency").GetString());
        }
    }

    [Fact]
    public async Task Two_Accounts_can_have_the_same_name()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            await AccountsApi.CreateAccountAsync(browser, "Savings", ct);
            await AccountsApi.CreateAccountAsync(browser, "Savings", ct);

            Assert.Equal(["Savings", "Savings"], await AccountsApi.ListNamesAsync(browser, ct));
        }
    }

    [Fact]
    public async Task Names_are_limited_to_100_characters_after_trimming()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            await AccountsApi.CreateAccountAsync(browser, $" {new string('a', 100)} ", ct);

            await AssertRejectedAsync(new { name = new string('a', 101), type = "cash", currency = "EUR" }, "name");
            await AssertRejectedAsync(new { name = " \t ", type = "cash", currency = "EUR" }, "name");
            await AssertRejectedAsync(new { type = "cash", currency = "EUR" }, "name");
            Assert.Single(await AccountsApi.ListAccountsAsync(browser, ct));
        }

        Task AssertRejectedAsync(object account, string field) => AssertRejectedWithReasonAsync(browser, account, field, ct);
    }

    [Fact]
    public async Task Only_EUR_is_accepted_as_the_currency()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            await AssertRejectedWithReasonAsync(browser, new { name = "Dollars", type = "cash", currency = "USD" }, "currency", ct);
            await AssertRejectedWithReasonAsync(browser, new { name = "Lower case", type = "cash", currency = "eur" }, "currency", ct);
            await AssertRejectedWithReasonAsync(browser, new { name = "None", type = "cash" }, "currency", ct);
            Assert.Empty(await AccountsApi.ListAccountsAsync(browser, ct));
        }
    }

    [Fact]
    public async Task An_unknown_or_missing_type_is_rejected()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            object[] accounts =
            [
                new { name = "Unknown", type = "loan", currency = "EUR" },
                new { name = "Number", type = 99, currency = "EUR" },
                new { name = "Number as text", type = "99", currency = "EUR" },
                new { name = "Missing", currency = "EUR" },
            ];
            foreach (var account in accounts)
            {
                using var response = await AccountsApi.PostAccountAsync(browser, account, ct);
                Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            }

            Assert.Empty(await AccountsApi.ListAccountsAsync(browser, ct));
        }
    }

    [Fact]
    public async Task A_User_cannot_create_an_Account_in_a_Workspace_they_are_not_a_member_of()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, admin) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        var (other, othersWorkspace) = await OtherUser.SignInAsync(app, ct);
        using (admin)
        using (other)
        {
            var account = new { name = "Intruder", type = "cash", currency = "EUR" };
            foreach (var workspace in (Guid[])[othersWorkspace, Guid.NewGuid()])
            {
                using var response = await AccountsApi.PostAccountAsync(admin, account, ct, workspace);
                Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            }

            Assert.Empty(await AccountsApi.ListAccountsAsync(other, ct));
            using var own = await AccountsApi.PostAccountAsync(other, account, ct, othersWorkspace);
            Assert.Equal(HttpStatusCode.Created, own.StatusCode);
            Assert.Equal(["Intruder"], await AccountsApi.ListNamesAsync(other, ct));
        }
    }

    private static async Task AssertRejectedWithReasonAsync(HttpClient browser, object account, string field, CancellationToken ct)
    {
        using var response = await AccountsApi.PostAccountAsync(browser, account, ct);
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>(ct);
        Assert.Equal(field, Assert.Single(problem.GetProperty("errors").EnumerateObject()).Name);
    }
}
