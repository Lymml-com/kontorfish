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

    /// <summary>The Accounts with their balances on the day it is in this time zone.</summary>
    public static async Task<List<JsonElement>> ListAccountsInAsync(HttpClient browser, string timeZone, CancellationToken ct)
    {
        var body = await browser.GetFromJsonAsync<JsonElement>(
            new Uri($"/api/accounts?timeZone={Uri.EscapeDataString(timeZone)}", UriKind.Relative), ct);
        return [.. body.GetProperty("accounts").EnumerateArray()];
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

    /// <param name="version">The version to edit, or <c>null</c> for the current one.</param>
    public static async Task<HttpResponseMessage> PutAccountAsync(
        HttpClient browser, Guid id, object account, CancellationToken ct, uint? version = null)
    {
        var body = JsonSerializer.SerializeToNode(account, JsonSerializerOptions.Web)!.AsObject();
        body["version"] = version ?? await ReadVersionAsync(browser, id, ct);
        return await browser.PutAsJsonAsync($"/api/accounts/{id}", body, ct);
    }

    /// <summary>The current version, or 0 if the User can't reach the Account.</summary>
    public static async Task<uint> ReadVersionAsync(HttpClient browser, Guid id, CancellationToken ct)
    {
        using var response = await GetAccountAsync(browser, id, ct);
        return response.IsSuccessStatusCode
            ? (await response.Content.ReadFromJsonAsync<JsonElement>(ct)).GetProperty("version").GetUInt32()
            : 0;
    }

    private static string Path(Guid? workspaceId) =>
        workspaceId is null ? "/api/accounts" : $"/api/accounts?workspaceId={workspaceId}";
}
