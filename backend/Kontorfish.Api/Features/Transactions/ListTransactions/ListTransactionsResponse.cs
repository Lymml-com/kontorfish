using System.Text.Json.Serialization;
using Kontorfish.Api.Common.Accounts;

namespace Kontorfish.Api.Features.Transactions.ListTransactions;

/// <param name="Account">The Account, whose balances belong to exactly these transactions.</param>
/// <param name="Upcoming">The transactions after today, the nearest day first. Within a day, the order is the same as below.</param>
/// <param name="Transactions">Those up to today, the newest first. The opening transaction is the last of its day.</param>
public sealed record ListTransactionsResponse(
    TransactionsAccount Account, IReadOnlyList<ListedTransaction> Upcoming, IReadOnlyList<ListedTransaction> Transactions);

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
public sealed record ListedTransaction(
    Guid Id,
    TransactionType Type,
    DateOnly Date,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long Amount,
    string? Title,
    string? Payee);
