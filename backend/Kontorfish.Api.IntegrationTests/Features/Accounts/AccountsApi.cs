using System.Text.Json;
using Kontorfish.Api.IntegrationTests.Features.Authentication;

namespace Kontorfish.Api.IntegrationTests.Features.Accounts;

/// <summary>The requests the tests of Accounts share.</summary>
internal static class AccountsApi
{
    /// <summary>A browser in which the first User of a new instance is signed in.</summary>
    public static async Task<(DistributedApplication App, HttpClient Browser)> SignInOnNewInstanceAsync(
        SharedApp sharedApp, CancellationToken ct)
    {
        var app = await FirstUser.SignUpOnNewInstanceAsync(sharedApp, ct);
        var browser = KontorfishApp.CreateBrowser(app);
        await FirstUser.SignInAsync(browser, ct);
        return (app, browser);
    }

    public static Task<HttpResponseMessage> PostAccountAsync(
        HttpClient browser, object account, CancellationToken ct, Guid? workspaceId = null) =>
        browser.PostAsJsonAsync(Path(workspaceId), account, ct);

    public static async Task CreateAccountAsync(HttpClient browser, string name, CancellationToken ct)
    {
        using var response = await PostAccountAsync(browser, new { name, type = "checking", currency = "EUR" }, ct);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
    }

    public static Task<HttpResponseMessage> GetAccountsAsync(HttpClient browser, CancellationToken ct, Guid? workspaceId = null) =>
        browser.GetAsync(new Uri(Path(workspaceId), UriKind.Relative), ct);

    public static async Task<List<JsonElement>> ListAccountsAsync(HttpClient browser, CancellationToken ct, Guid? workspaceId = null)
    {
        using var response = await GetAccountsAsync(browser, ct, workspaceId);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>(ct);
        return [.. body.GetProperty("accounts").EnumerateArray()];
    }

    public static async Task<IEnumerable<string?>> ListNamesAsync(HttpClient browser, CancellationToken ct) =>
        (await ListAccountsAsync(browser, ct)).Select(account => account.GetProperty("name").GetString());

    public static async Task<Guid> FindIdAsync(HttpClient browser, string name, CancellationToken ct) =>
        (await ListAccountsAsync(browser, ct))
            .Single(account => account.GetProperty("name").GetString() == name).GetProperty("id").GetGuid();

    public static Task<HttpResponseMessage> GetAccountAsync(HttpClient browser, Guid id, CancellationToken ct) =>
        browser.GetAsync(new Uri($"/api/accounts/{id}", UriKind.Relative), ct);

    public static async Task<JsonElement> ReadAccountAsync(HttpClient browser, Guid id, CancellationToken ct)
    {
        using var response = await GetAccountAsync(browser, id, ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.Content.ReadFromJsonAsync<JsonElement>(ct);
    }

    private static string Path(Guid? workspaceId) =>
        workspaceId is null ? "/api/accounts" : $"/api/accounts?workspaceId={workspaceId}";
}
