using System.Text.Json.Serialization;
using Kontorfish.Api.Common.Accounts;

namespace Kontorfish.Api.Features.Transactions.ListTransactions;

/// <param name="Account">The Account, whose balances count all its transactions, not only those listed.</param>
/// <param name="Upcoming">
/// The first 50 transactions after today, the nearest day first. Within a day, the order is the same as below.
/// </param>
/// <param name="MoreUpcoming">
/// If there are more upcoming transactions, where the next part starts: pass it to
/// <c>/accounts/{accountId}/transactions/more</c>. Otherwise <c>null</c>.
/// </param>
/// <param name="Transactions">
/// The first 50 up to today, the newest first. Within a day, the one entered last comes first, and the opening transaction
/// is the last.
/// </param>
/// <param name="MoreTransactions">The same as <c>moreUpcoming</c>, for the transactions up to today.</param>
public sealed record ListTransactionsResponse(
    TransactionsAccount Account,
    IReadOnlyList<ListedTransaction> Upcoming,
    string? MoreUpcoming,
    IReadOnlyList<ListedTransaction> Transactions,
    string? MoreTransactions);

/// <param name="Id">The Account's ID.</param>
/// <param name="Name">The Account's name.</param>
/// <param name="Currency">ISO 4217 code of the currency of every amount.</param>
/// <param name="Balance">The sum of the transactions up to and including today, in the currency's minor unit.</param>
/// <param name="ProjectedBalance">The sum of all transactions, or <c>null</c> if none is upcoming.</param>
/// <param name="HasStartingBalance">Whether it has an opening transaction. Without one, it started at zero.</param>
public sealed record TransactionsAccount(
    Guid Id,
    string Name,
    string Currency,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long Balance,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long? ProjectedBalance,
    bool HasStartingBalance);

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
public sealed record ListedTransaction(
    Guid Id,
    TransactionType Type,
    DateOnly Date,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long Amount,
    string? Title,
    NamedPayee? Payee,
    OtherAccount? OtherAccount,
    Guid? RecurringTransactionId);
