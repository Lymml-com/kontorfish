using System.Text.Json;
using Kontorfish.Api.Common.RecurringTransactions;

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
    public static Task<HttpResponseMessage> PutAsync(
        HttpClient browser, Guid id, object recurringTransaction, CancellationToken ct, uint? version = null) =>
        Versions.PutAsync(browser, PathOf(id), recurringTransaction, version, ct);

    /// <param name="version">The version to delete, or <c>null</c> for the current one.</param>
    public static Task<HttpResponseMessage> DeleteAsync(
        HttpClient browser, Guid id, CancellationToken ct, uint? version = null) =>
        Versions.DeleteAsync(browser, PathOf(id), version, ct);

    /// <summary>The current version, or 0 if the User can't reach the recurring transaction.</summary>
    public static Task<uint> ReadVersionAsync(HttpClient browser, Guid id, CancellationToken ct) =>
        Versions.ReadAsync(browser, PathOf(id), ct);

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

    /// <summary>Creates what is due, like the worker.</summary>
    public static async Task CreateDueAsync(DistributedApplication app, Guid id, CancellationToken ct)
    {
        await using var db = await Database.OpenAsync(app, ct);
        await db.CreateDueAsync(id, TimeProvider.System, ct);
    }

    /// <summary>What sets up a weekly expense, which differs only in its payee and first date.</summary>
    public static object Weekly(string? payee, DateOnly firstDate) => new
    {
        amount = -5_000,
        title = "Rent",
        payeeName = payee,
        intervalCount = 1,
        intervalUnit = "weeks",
        firstDate,
        timeZone = "Etc/UTC",
    };

    /// <summary>The same with an existing payee.</summary>
    public static object Weekly(Guid payeeId, DateOnly firstDate) => new
    {
        amount = -5_000,
        title = "Rent",
        payeeId,
        intervalCount = 1,
        intervalUnit = "weeks",
        firstDate,
        timeZone = "Etc/UTC",
    };

    /// <summary>What edits one set up with <see cref="Weekly(string?, DateOnly)"/>.</summary>
    public static object Edit(Guid accountId, string? payee, DateOnly nextDate, string applyTo = "all") => new
    {
        accountId,
        amount = -5_000,
        title = "Rent",
        payeeName = payee,
        intervalCount = 1,
        intervalUnit = "weeks",
        nextDate,
        applyTo,
    };

    /// <summary>The same with an existing payee.</summary>
    public static object Edit(Guid accountId, Guid payeeId, DateOnly nextDate, string? applyTo = "all") => new
    {
        accountId,
        amount = -5_000,
        title = "Rent",
        payeeId,
        intervalCount = 1,
        intervalUnit = "weeks",
        nextDate,
        applyTo,
    };

    private static Uri PathOf(Guid id) => new($"/api/recurring-transactions/{id}", UriKind.Relative);
}
