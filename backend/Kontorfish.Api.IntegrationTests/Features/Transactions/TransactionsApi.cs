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
    public static async Task<Guid> RecordAsync(
        HttpClient browser, Guid accountId, string title, long amount, DateOnly date, CancellationToken ct)
    {
        using var response = await PostAsync(browser, accountId, new { amount, date, title, timeZone = "UTC" }, ct);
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
}
