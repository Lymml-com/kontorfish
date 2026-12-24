using System.Text.Json;

namespace Kontorfish.Api.IntegrationTests.Features.RecurringTransactions;

/// <summary>The requests the tests of recurring transactions share.</summary>
internal static class RecurringTransactionsApi
{
    public static Task<HttpResponseMessage> PostAsync(
        HttpClient browser, Guid accountId, object recurringTransaction, CancellationToken ct) =>
        browser.PostAsJsonAsync($"/api/accounts/{accountId}/recurring-transactions", recurringTransaction, ct);

    /// <summary>Sets one up and returns its ID.</summary>
    public static async Task<Guid> SetUpAsync(
        HttpClient browser, Guid accountId, object recurringTransaction, CancellationToken ct)
    {
        using var response = await PostAsync(browser, accountId, recurringTransaction, ct);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<JsonElement>(ct)).GetProperty("id").GetGuid();
    }

    public static Task<HttpResponseMessage> GetListAsync(HttpClient browser, CancellationToken ct, Guid? workspaceId = null) =>
        browser.GetAsync(
            new Uri(
                "/api/recurring-transactions" + (workspaceId is null ? "" : $"?workspaceId={workspaceId}"), UriKind.Relative),
            ct);

    /// <summary>The recurring transactions of the Workspace in their order.</summary>
    public static async Task<List<JsonElement>> ListAsync(HttpClient browser, CancellationToken ct, Guid? workspaceId = null)
    {
        using var response = await GetListAsync(browser, ct, workspaceId);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>(ct);
        return [.. body.GetProperty("recurringTransactions").EnumerateArray()];
    }
}
