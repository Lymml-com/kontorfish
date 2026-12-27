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

    public static Task<HttpResponseMessage> GetAsync(HttpClient browser, Guid id, CancellationToken ct) =>
        browser.GetAsync(PathOf(id), ct);

    public static async Task<JsonElement> ReadAsync(HttpClient browser, Guid id, CancellationToken ct)
    {
        using var response = await GetAsync(browser, id, ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.Content.ReadFromJsonAsync<JsonElement>(ct);
    }

    /// <param name="version">The version to edit, or <c>null</c> for the current one.</param>
    public static async Task<HttpResponseMessage> PutAsync(
        HttpClient browser, Guid id, object recurringTransaction, CancellationToken ct, uint? version = null)
    {
        var body = JsonSerializer.SerializeToNode(recurringTransaction, JsonSerializerOptions.Web)!.AsObject();
        body["version"] = version ?? await ReadVersionAsync(browser, id, ct);
        return await browser.PutAsJsonAsync(PathOf(id), body, ct);
    }

    /// <param name="version">The version to delete, or <c>null</c> for the current one.</param>
    public static async Task<HttpResponseMessage> DeleteAsync(
        HttpClient browser, Guid id, CancellationToken ct, uint? version = null)
    {
        version ??= await ReadVersionAsync(browser, id, ct);
        return await browser.DeleteAsync(new Uri($"{PathOf(id)}?version={version}", UriKind.Relative), ct);
    }

    /// <summary>The current version, or 0 if the User can't reach the recurring transaction.</summary>
    public static async Task<uint> ReadVersionAsync(HttpClient browser, Guid id, CancellationToken ct)
    {
        using var response = await GetAsync(browser, id, ct);
        return response.IsSuccessStatusCode
            ? (await response.Content.ReadFromJsonAsync<JsonElement>(ct)).GetProperty("version").GetUInt32()
            : 0;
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

    private static Uri PathOf(Guid id) => new($"/api/recurring-transactions/{id}", UriKind.Relative);
}
