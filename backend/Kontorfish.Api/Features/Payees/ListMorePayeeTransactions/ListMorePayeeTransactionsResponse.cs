using System.Text.Json.Serialization;
using Kontorfish.Api.Common.Accounts;

namespace Kontorfish.Api.Features.Payees.ListMorePayeeTransactions;

/// <param name="Transactions">
/// Up to 50 transactions that come right after the previous part, in the same order. Transactions added before that
/// position since the first part are left out, so that none is listed twice.
/// </param>
/// <param name="More">Where the next part starts, or <c>null</c> if this is the last one.</param>
public sealed record ListMorePayeeTransactionsResponse(IReadOnlyList<ContinuedPayeeTransaction> Transactions, string? More);

/// <param name="Id">The transaction's ID.</param>
/// <param name="Date">The calendar day it counts for.</param>
/// <param name="Amount">In the minor unit of the Account's currency, negative for an expense.</param>
/// <param name="Title">What the User recognises it by.</param>
/// <param name="Account">The Account it belongs to.</param>
/// <param name="RecurringTransactionId">The recurring transaction that created it, or <c>null</c> if there is none.</param>
public sealed record ContinuedPayeeTransaction(
    Guid Id,
    DateOnly Date,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long Amount,
    string? Title,
    AccountOfTransaction Account,
    Guid? RecurringTransactionId);
