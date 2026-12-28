using System.Text.Json;
using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.IntegrationTests.Features.RecurringTransactions;
using Kontorfish.Api.IntegrationTests.Features.Transactions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace Kontorfish.Api.IntegrationTests.Features.Payees;

/// <summary>What the tests of requests that overlap with renaming or merging payees share.</summary>
internal static class OverlappingRequests
{
    public static DateOnly NextWeek => TransactionsApi.Today.AddDays(7);

    /// <summary>Stops everyone who adds or removes a mention, or renames or merges a payee, when they need the lock on the payees.</summary>
    public static async Task<IDbContextTransaction> HoldPayeesAsync(
        KontorfishDbContext holder, DistributedApplication app, Guid account, CancellationToken ct)
    {
        var workspace = await PayeesApi.WorkspaceOfAsync(app, account, ct);
        var holding = await holder.Database.BeginTransactionAsync(ct);
        await holder.LockPayeesAsync([workspace], ct);
        return holding;
    }

    /// <summary>
    /// Stops a rename or merge of the payee when it has taken all its locks and saves the name or deletes the payee. Like a
    /// rename, it doesn't stop the worker from creating what names the payee.
    /// </summary>
    public static async Task<IDbContextTransaction> HoldPayeeAsync(KontorfishDbContext holder, Guid payee, CancellationToken ct)
    {
        var holding = await holder.Database.BeginTransactionAsync(ct);
        await holder.Database.ExecuteSqlAsync($"""SELECT 1 FROM "Payees" WHERE "Id" = {payee} FOR NO KEY UPDATE""", ct);
        return holding;
    }

    /// <summary>Stops everyone who changes this recurring transaction or needs it to stay as it is.</summary>
    public static async Task<IDbContextTransaction> HoldRecurringTransactionAsync(
        KontorfishDbContext holder, Guid rule, CancellationToken ct)
    {
        var holding = await holder.Database.BeginTransactionAsync(ct);
        await holder.LockRecurringTransactionAsync(rule, ct);
        return holding;
    }

    /// <summary>Enters a transaction or a recurring transaction with this payee.</summary>
    public static Task<HttpResponseMessage> NameAsync(
        HttpClient browser, Guid account, string? payee, bool recurring, CancellationToken ct) => recurring
        ? RecurringTransactionsApi.PostAsync(browser, account, RecurringTransactionsApi.Weekly(payee, NextWeek), ct)
        : TransactionsApi.PostAsync(browser, account, PayeesApi.Expense(account, payee), ct);

    public static Task<HttpResponseMessage> EditAsync(
        HttpClient browser, Guid account, Guid id, string? payee, bool recurring, CancellationToken ct) => recurring
        ? RecurringTransactionsApi.PutAsync(browser, id, RecurringTransactionsApi.Edit(account, payee, NextWeek), ct)
        : TransactionsApi.PutAsync(browser, id, PayeesApi.Expense(account, payee), ct);

    /// <summary>Enters a transaction or a recurring transaction with this existing payee, or gives it to one.</summary>
    /// <param name="edited">The one that gets the payee, or <c>null</c> to enter a new one.</param>
    public static Task<HttpResponseMessage> SaveByIdAsync(
        HttpClient browser, Guid account, Guid payee, Guid? edited, bool recurring, CancellationToken ct) => (edited, recurring) switch
        {
            (null, false) => TransactionsApi.PostAsync(browser, account, PayeesApi.Expense(account, payee), ct),
            (null, true) => RecurringTransactionsApi.PostAsync(browser, account, RecurringTransactionsApi.Weekly(payee, NextWeek), ct),
            ({ } id, false) => TransactionsApi.PutAsync(browser, id, PayeesApi.Expense(account, payee), ct),
            ({ } id, true) => RecurringTransactionsApi.PutAsync(
                browser, id, RecurringTransactionsApi.Edit(account, payee, NextWeek), ct),
        };

    public static Task<HttpResponseMessage> DeleteAsync(HttpClient browser, Guid id, bool recurring, CancellationToken ct) =>
        recurring ? RecurringTransactionsApi.DeleteAsync(browser, id, ct) : TransactionsApi.DeleteAsync(browser, id, ct);

    /// <summary>What the worker does with a rule that is due today, without committing.</summary>
    public static Task CreateDueTodayAsync(KontorfishDbContext db, Guid rule, CancellationToken ct) =>
        CreateDueAsync(db, rule, TransactionsApi.Today, ct);

    public static async Task CreateDueAsync(KontorfishDbContext db, Guid rule, DateOnly from, CancellationToken ct)
    {
        var recurring = await db.LockRecurringTransactionAsync(rule, ct);
        recurring!.NextDate = from;
        await db.CreateDueAsync(recurring, DateTimeOffset.UtcNow, ct);
        await db.SaveChangesAsync(ct);
    }

    public static async Task<Guid> IdOfAsync(Task<HttpResponseMessage> creating, CancellationToken ct)
    {
        using var response = await creating;
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<JsonElement>(ct)).GetProperty("id").GetGuid();
    }

    public static async Task<IEnumerable<HttpStatusCode>> StatusesAsync(params Task<HttpResponseMessage>[] requests) =>
        (await Task.WhenAll(requests)).Select(response => response.StatusCode);

    public static async Task AssertNoneUnusedAsync(DistributedApplication app, CancellationToken ct)
    {
        await using var db = await Database.OpenAsync(app, ct);
        Assert.False(await db.Payees.AnyAsync(
            payee => !db.Transactions.Any(t => t.PayeeId == payee.Id) && !db.RecurringTransactions.Any(r => r.PayeeId == payee.Id), ct));
    }
}
