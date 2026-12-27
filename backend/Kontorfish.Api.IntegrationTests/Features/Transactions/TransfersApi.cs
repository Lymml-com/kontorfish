using System.Text.Json;

namespace Kontorfish.Api.IntegrationTests.Features.Transactions;

/// <summary>The requests the tests of transfers share.</summary>
internal static class TransfersApi
{
    /// <summary>Creates an Account and returns its ID.</summary>
    public static async Task<Guid> CreateAccountAsync(HttpClient browser, string name, CancellationToken ct)
    {
        await Accounts.AccountsApi.CreateAccountAsync(browser, name, ct);
        return await Accounts.AccountsApi.FindIdAsync(browser, name, ct);
    }

    /// <summary>Records a transfer dated 2026-12-01 and returns the ID of its side in <paramref name="account"/>.</summary>
    /// <param name="amount">Negative if the money goes to the other Account.</param>
    public static async Task<Guid> RecordAsync(
        HttpClient browser, Guid account, Guid otherAccountId, long amount, CancellationToken ct, DateOnly? date = null)
    {
        using var response = await TransactionsApi.PostAsync(
            browser,
            account,
            new { amount, date = date ?? new DateOnly(2026, 12, 1), title = "Savings plan", otherAccountId, timeZone = "UTC" },
            ct);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<JsonElement>(ct)).GetProperty("id").GetGuid();
    }

    /// <summary>Records a transfer of 1.00 from a new Account "Checking" to a new Account "Savings".</summary>
    public static async Task<(Guid Checking, Guid Savings, Guid Side, Guid Other)> RecordBetweenNewAccountsAsync(
        HttpClient browser, CancellationToken ct)
    {
        var checking = await CreateAccountAsync(browser, "Checking", ct);
        var savings = await CreateAccountAsync(browser, "Savings", ct);
        var side = await RecordAsync(browser, checking, savings, -100, ct);
        return (checking, savings, side, Assert.Single((await ReadAsync(browser, savings, ct)).Transactions));
    }

    /// <summary>The balance of an Account and the IDs of its transactions up to today.</summary>
    public static async Task<(long Balance, IReadOnlyList<Guid> Transactions)> ReadAsync(
        HttpClient browser, Guid account, CancellationToken ct)
    {
        var (shown, transactions) = await TransactionsApi.ReadAsync(browser, account, ct);
        return (shown.GetProperty("balance").GetInt64(), [.. transactions.Select(t => t.GetProperty("id").GetGuid())]);
    }

    /// <summary>The versions of the side with this ID and of the other one.</summary>
    public static async Task<(uint Version, uint? OtherVersion)> ReadVersionsAsync(HttpClient browser, Guid id, CancellationToken ct)
    {
        var side = await TransactionsApi.ReadTransactionAsync(browser, id, ct);
        return (side.GetProperty("version").GetUInt32(), side.GetProperty("otherVersion").GetUInt32());
    }

    public static Task<HttpResponseMessage> DeleteAsync(
        HttpClient browser, Guid id, (uint Version, uint? OtherVersion) versions, CancellationToken ct)
    {
        var query = $"version={versions.Version}" + (versions.OtherVersion is { } other ? $"&otherVersion={other}" : "");
        return browser.DeleteAsync(new Uri($"/api/transactions/{id}?{query}", UriKind.Relative), ct);
    }

    /// <summary>Edits a side. The versions replace those in <paramref name="transaction"/>, if any.</summary>
    public static Task<HttpResponseMessage> PutAsync(
        HttpClient browser, Guid id, object transaction, (uint Version, uint? OtherVersion) versions, CancellationToken ct)
    {
        var body = JsonSerializer.SerializeToNode(transaction, JsonSerializerOptions.Web)!.AsObject();
        body["otherVersion"] = versions.OtherVersion;
        return TransactionsApi.PutAsync(browser, id, body, ct, versions.Version);
    }
}
