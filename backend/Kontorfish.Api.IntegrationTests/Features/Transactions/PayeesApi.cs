using System.Text.Json;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.IntegrationTests.Features.Transactions;

/// <summary>What the tests of payees share.</summary>
internal static class PayeesApi
{
    /// <summary>What a request for an expense of 1.00 on 2026-12-01 sends.</summary>
    public static object Expense(Guid accountId, string? payee) =>
        new { accountId, amount = -100, date = "2026-12-01", title = "Shopping", payee, timeZone = "UTC" };

    /// <summary>Records an expense and returns its ID.</summary>
    public static async Task<Guid> RecordAsync(HttpClient browser, Guid account, string? payee, CancellationToken ct)
    {
        using var response = await TransactionsApi.PostAsync(browser, account, Expense(account, payee), ct);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<JsonElement>(ct)).GetProperty("id").GetGuid();
    }

    public static async Task SetAsync(HttpClient browser, Guid transaction, Guid account, string? payee, CancellationToken ct)
    {
        using var response = await TransactionsApi.PutAsync(browser, transaction, Expense(account, payee), ct);
        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
    }

    /// <summary>The name of a transaction's payee.</summary>
    public static async Task<string?> ReadAsync(HttpClient browser, Guid transaction, CancellationToken ct) =>
        (await TransactionsApi.ReadTransactionAsync(browser, transaction, ct)).GetProperty("payee").GetString();

    /// <summary>The names of all payees in all Workspaces, in alphabetical order. The endpoint shows only one Workspace's.</summary>
    public static async Task<List<string>> ListAsync(DistributedApplication app, CancellationToken ct)
    {
        await using var db = await Database.OpenAsync(app, ct);
        return [.. (await db.Payees.Select(payee => payee.Name).ToListAsync(ct)).Order(StringComparer.Ordinal)];
    }

    /// <summary>The ID of the payee with exactly this name in the User's Workspace.</summary>
    public static async Task<Guid> FindIdAsync(HttpClient browser, string name, CancellationToken ct) =>
        (await browser.GetFromJsonAsync<JsonElement>(new Uri("/api/payees/with-mentions", UriKind.Relative), ct))
            .GetProperty("payees").EnumerateArray()
            .Single(payee => payee.GetProperty("name").GetString() == name).GetProperty("id").GetGuid();

    public static Task<HttpResponseMessage> GetPayeeAsync(HttpClient browser, Guid id, CancellationToken ct) =>
        browser.GetAsync(PathOf(id), ct);

    /// <summary>The current version, or 0 if the User can't reach the payee.</summary>
    public static Task<uint> ReadVersionAsync(HttpClient browser, Guid id, CancellationToken ct) =>
        Versions.ReadAsync(browser, PathOf(id), ct);

    /// <param name="version">The version to rename, or <c>null</c> for the current one.</param>
    public static Task<HttpResponseMessage> RenameAsync(
        HttpClient browser, Guid id, string? name, CancellationToken ct, uint? version = null) =>
        Versions.PutAsync(browser, PathOf(id), new { name }, version, ct);

    /// <summary>The ID of the Workspace that an Account is in.</summary>
    public static async Task<Guid> WorkspaceOfAsync(DistributedApplication app, Guid account, CancellationToken ct)
    {
        await using var db = await Database.OpenAsync(app, ct);
        return await db.Accounts.Where(a => a.Id == account).Select(a => a.WorkspaceId).SingleAsync(ct);
    }

    private static Uri PathOf(Guid id) => new($"/api/payees/{id}", UriKind.Relative);
}
