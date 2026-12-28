using System.Text.Json.Serialization;
using Kontorfish.Api.Common.Accounts;

namespace Kontorfish.Api.Features.Transactions.ListMoreTransactions;

/// <param name="Transactions">
/// Up to 50 transactions that come right after the previous part, in the same order. Transactions added before that
/// position since the first part are left out, so that none is listed twice.
/// </param>
/// <param name="More">Where the next part starts, or <c>null</c> if this is the last one.</param>
public sealed record ListMoreTransactionsResponse(IReadOnlyList<ContinuedTransaction> Transactions, string? More);

/// <param name="Id">The transaction's ID.</param>
/// <param name="Type">Whether it is the opening transaction, which has no title.</param>
/// <param name="Date">The calendar day it counts for.</param>
/// <param name="Amount">In the currency's minor unit, negative for an expense.</param>
/// <param name="Title">What the User recognises it by.</param>
/// <param name="Payee">Who was paid or who paid, if the User has entered it.</param>
/// <param name="OtherAccount">
/// If it is one side of a transfer, where the money goes to or, if the amount is positive, comes from. Otherwise <c>null</c>.
/// </param>
/// <param name="RecurringTransactionId">
/// The recurring transaction that created it or the other side of its transfer, or <c>null</c> if there is none.
/// </param>
public sealed record ContinuedTransaction(
    Guid Id,
    TransactionType Type,
    DateOnly Date,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long Amount,
    string? Title,
    NamedPayee? Payee,
    OtherAccount? OtherAccount,
    Guid? RecurringTransactionId);
