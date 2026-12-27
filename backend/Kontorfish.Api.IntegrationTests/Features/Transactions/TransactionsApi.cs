using System.Text.Json;
using Kontorfish.Api.IntegrationTests.Features.Accounts;

namespace Kontorfish.Api.IntegrationTests.Features.Transactions;

/// <summary>The requests the tests of transactions share.</summary>
internal static class TransactionsApi
{
    /// <summary>The User's day in these tests, whose requests use UTC.</summary>
    public static DateOnly Today => DateOnly.FromDateTime(DateTime.UtcNow);

    /// <summary>Creates an Account and returns its ID.</summary>
    public static async Task<Guid> CreateAccountAsync(HttpClient browser, CancellationToken ct, long startingBalance = 0)
    {
        using var response = await AccountsApi.PostAccountAsync(
            browser,
            new { name = "Wallet", type = "cash", currency = "EUR", startingBalance = new { amount = startingBalance, timeZone = "UTC" } },
            ct);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<JsonElement>(ct)).GetProperty("id").GetGuid();
    }

    public static Task<HttpResponseMessage> PostAsync(HttpClient browser, Guid accountId, object transaction, CancellationToken ct) =>
        browser.PostAsJsonAsync($"/api/accounts/{accountId}/transactions", transaction, ct);

    /// <summary>Records a transaction and returns its ID.</summary>
    /// <param name="acceptBeforeStart">Whether it may be dated before the starting balance.</param>
    public static async Task<Guid> RecordAsync(
        HttpClient browser, Guid accountId, string title, long amount, DateOnly date, CancellationToken ct, bool acceptBeforeStart = false)
    {
        using var response = await PostAsync(browser, accountId, new { amount, date, title, timeZone = "UTC", acceptBeforeStart }, ct);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<JsonElement>(ct)).GetProperty("id").GetGuid();
    }

    public static Task<HttpResponseMessage> GetAsync(
        HttpClient browser, Guid accountId, CancellationToken ct, string timeZone = "UTC") =>
        browser.GetAsync(
            new Uri($"/api/accounts/{accountId}/transactions?timeZone={Uri.EscapeDataString(timeZone)}", UriKind.Relative), ct);

    /// <summary>The Account with its balance, and its transactions up to today in their order.</summary>
    public static async Task<(JsonElement Account, List<JsonElement> Transactions)> ReadAsync(
        HttpClient browser, Guid accountId, CancellationToken ct)
    {
        var body = await ReadPageAsync(browser, accountId, "UTC", ct);
        return (body.GetProperty("account"), [.. body.GetProperty("transactions").EnumerateArray()]);
    }

    /// <summary>Everything the API answers for an Account's page in this time zone.</summary>
    public static async Task<JsonElement> ReadPageAsync(
        HttpClient browser, Guid accountId, string timeZone, CancellationToken ct)
    {
        using var response = await GetAsync(browser, accountId, ct, timeZone);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.Content.ReadFromJsonAsync<JsonElement>(ct);
    }

    public static Task<HttpResponseMessage> GetMoreAsync(HttpClient browser, Guid accountId, string after, CancellationToken ct) =>
        browser.GetAsync(
            new Uri($"/api/accounts/{accountId}/transactions/more?after={Uri.EscapeDataString(after)}", UriKind.Relative), ct);

    /// <summary>The next part of a section, which continues where <paramref name="after"/> says.</summary>
    public static async Task<JsonElement> ReadMoreAsync(HttpClient browser, Guid accountId, string after, CancellationToken ct)
    {
        using var response = await GetMoreAsync(browser, accountId, after, ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.Content.ReadFromJsonAsync<JsonElement>(ct);
    }

    public static Task<HttpResponseMessage> GetTransactionAsync(HttpClient browser, Guid id, CancellationToken ct) =>
        browser.GetAsync(TransactionPath(id), ct);

    public static async Task<JsonElement> ReadTransactionAsync(HttpClient browser, Guid id, CancellationToken ct)
    {
        using var response = await GetTransactionAsync(browser, id, ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.Content.ReadFromJsonAsync<JsonElement>(ct);
    }

    /// <param name="version">The version to edit, or <c>null</c> for the current one.</param>
    public static async Task<HttpResponseMessage> PutAsync(
        HttpClient browser, Guid id, object transaction, CancellationToken ct, uint? version = null)
    {
        var body = JsonSerializer.SerializeToNode(transaction, JsonSerializerOptions.Web)!.AsObject();
        body["version"] = version ?? await ReadVersionAsync(browser, id, ct);
        return await browser.PutAsJsonAsync(TransactionPath(id), body, ct);
    }

    /// <param name="version">The version to delete, or <c>null</c> for the current one.</param>
    public static async Task<HttpResponseMessage> DeleteAsync(
        HttpClient browser, Guid id, CancellationToken ct, uint? version = null)
    {
        version ??= await ReadVersionAsync(browser, id, ct);
        return await browser.DeleteAsync(new Uri($"{TransactionPath(id)}?version={version}", UriKind.Relative), ct);
    }

    /// <summary>The current version, or 0 if the User can't reach the transaction.</summary>
    public static async Task<uint> ReadVersionAsync(HttpClient browser, Guid id, CancellationToken ct)
    {
        using var response = await GetTransactionAsync(browser, id, ct);
        return response.IsSuccessStatusCode
            ? (await response.Content.ReadFromJsonAsync<JsonElement>(ct)).GetProperty("version").GetUInt32()
            : 0;
    }

    public static Task<HttpResponseMessage> GetStartingBalanceAsync(HttpClient browser, Guid accountId, CancellationToken ct) =>
        browser.GetAsync(StartingBalancePath(accountId), ct);

    public static Task<HttpResponseMessage> AddStartingBalanceAsync(
        HttpClient browser, Guid accountId, object startingBalance, CancellationToken ct) =>
        browser.PostAsJsonAsync(StartingBalancePath(accountId), startingBalance, ct);

    /// <param name="version">The version to edit, or <c>null</c> for the current one.</param>
    public static async Task<HttpResponseMessage> EditStartingBalanceAsync(
        HttpClient browser, Guid accountId, object startingBalance, CancellationToken ct, uint? version = null)
    {
        var body = JsonSerializer.SerializeToNode(startingBalance, JsonSerializerOptions.Web)!.AsObject();
        body["version"] = version ?? await ReadStartingBalanceVersionAsync(browser, accountId, ct);
        return await browser.PutAsJsonAsync(StartingBalancePath(accountId), body, ct);
    }

    /// <param name="version">The version to delete, or <c>null</c> for the current one.</param>
    public static async Task<HttpResponseMessage> DeleteStartingBalanceAsync(
        HttpClient browser, Guid accountId, CancellationToken ct, uint? version = null)
    {
        version ??= await ReadStartingBalanceVersionAsync(browser, accountId, ct);
        return await browser.DeleteAsync(new Uri($"{StartingBalancePath(accountId)}?version={version}", UriKind.Relative), ct);
    }

    /// <summary>The current version, or 0 if there is none that the User can reach.</summary>
    public static async Task<uint> ReadStartingBalanceVersionAsync(HttpClient browser, Guid accountId, CancellationToken ct)
    {
        using var response = await GetStartingBalanceAsync(browser, accountId, ct);
        return response.IsSuccessStatusCode
            ? (await response.Content.ReadFromJsonAsync<JsonElement>(ct)).GetProperty("version").GetUInt32()
            : 0;
    }

    private static Uri StartingBalancePath(Guid accountId) => new($"/api/accounts/{accountId}/starting-balance", UriKind.Relative);

    private static Uri TransactionPath(Guid id) => new($"/api/transactions/{id}", UriKind.Relative);
}
