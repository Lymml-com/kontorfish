using System.Text.Json;
using Kontorfish.Api.IntegrationTests.Features.Authentication;

namespace Kontorfish.Api.IntegrationTests.Features.Accounts;

public sealed class EditAccountTests(SharedApp sharedApp)
{
    [Fact]
    public async Task Changes_only_the_name_and_type()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            await AccountsApi.CreateAccountAsync(browser, "Savings", ct);
            await AccountsApi.CreateAccountAsync(browser, "Wallet", ct);
            var id = await FindIdAsync(browser, "Wallet", ct);

            using var response = await PutAccountAsync(browser, id, new { name = "  Visa ", type = "creditCard", currency = "USD" }, ct);

            Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
            var account = await ReadAccountAsync(browser, id, ct);
            Assert.Equal(id, account.GetProperty("id").GetGuid());
            Assert.Equal("Visa", account.GetProperty("name").GetString());
            Assert.Equal("creditCard", account.GetProperty("type").GetString());
            Assert.Equal("EUR", account.GetProperty("currency").GetString());
            Assert.Equal(["Savings", "Visa"], await AccountsApi.ListNamesAsync(browser, ct));
        }
    }

    [Fact]
    public async Task Invalid_names_and_types_are_rejected()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            await AccountsApi.CreateAccountAsync(browser, "Wallet", ct);
            var id = await FindIdAsync(browser, "Wallet", ct);

            foreach (var name in (string?[])[null, " \t ", new string('a', 101)])
            {
                using var response = await PutAccountAsync(browser, id, new { name, type = "cash" }, ct);
                Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
                var problem = await response.Content.ReadFromJsonAsync<JsonElement>(ct);
                Assert.Equal("name", Assert.Single(problem.GetProperty("errors").EnumerateObject()).Name);
            }

            foreach (var account in (object[])[new { name = "Unknown", type = "loan" }, new { name = "Missing" }])
            {
                using var response = await PutAccountAsync(browser, id, account, ct);
                Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            }

            var unchanged = await ReadAccountAsync(browser, id, ct);
            Assert.Equal("Wallet", unchanged.GetProperty("name").GetString());
            Assert.Equal("checking", unchanged.GetProperty("type").GetString());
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
            var othersId = await FindIdAsync(other, "Other's", ct);

            foreach (var id in (Guid[])[othersId, Guid.NewGuid()])
            {
                using var read = await GetAccountAsync(admin, id, ct);
                Assert.Equal(HttpStatusCode.NotFound, read.StatusCode);
                using var saved = await PutAccountAsync(admin, id, new { name = "Intruder", type = "cash" }, ct);
                Assert.Equal(HttpStatusCode.NotFound, saved.StatusCode);
            }

            var unchanged = await ReadAccountAsync(other, othersId, ct);
            Assert.Equal("Other's", unchanged.GetProperty("name").GetString());
        }
    }

    private static async Task<Guid> FindIdAsync(HttpClient browser, string name, CancellationToken ct) =>
        (await AccountsApi.ListAccountsAsync(browser, ct))
            .Single(account => account.GetProperty("name").GetString() == name).GetProperty("id").GetGuid();

    private static Task<HttpResponseMessage> GetAccountAsync(HttpClient browser, Guid id, CancellationToken ct) =>
        browser.GetAsync(new Uri($"/api/accounts/{id}", UriKind.Relative), ct);

    private static Task<HttpResponseMessage> PutAccountAsync(HttpClient browser, Guid id, object account, CancellationToken ct) =>
        browser.PutAsJsonAsync($"/api/accounts/{id}", account, ct);

    private static async Task<JsonElement> ReadAccountAsync(HttpClient browser, Guid id, CancellationToken ct)
    {
        using var response = await GetAccountAsync(browser, id, ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.Content.ReadFromJsonAsync<JsonElement>(ct);
    }
}
