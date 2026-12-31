using System.Text.Json.Serialization;
using Kontorfish.Api.Common.Accounts;

namespace Kontorfish.Api.Features.Transactions.GetTransaction;

/// <param name="Id">The transaction's ID.</param>
/// <param name="Type">
/// Whether it is the Account's opening transaction, which has no title, payee or description, and which
/// <c>/accounts/{accountId}/starting-balance</c> corrects and deletes.
/// </param>
/// <param name="Account">The Account it belongs to.</param>
/// <param name="Amount">In the minor unit of the Account's currency, negative for an expense or debt.</param>
/// <param name="Date">The calendar day it counts for.</param>
/// <param name="Title">What the User recognises it by, or <c>null</c> if it is the opening transaction.</param>
/// <param name="Payee">Who was paid or who paid, if the User has entered it.</param>
/// <param name="OtherAccount">
/// If it is one side of a transfer, where the money goes to or, if the amount is positive, comes from. Otherwise <c>null</c>.
/// </param>
/// <param name="OtherSide">The other side if it is part of a transfer. Otherwise <c>null</c>.</param>
/// <param name="Description">Anything else the User wanted to remember.</param>
/// <param name="RecurringTransaction">
/// The recurring transaction that created it or the other side of its transfer, or <c>null</c> if there is none.
/// </param>
/// <param name="Version">To send along when editing or deleting it, which fails if it has changed since.</param>
/// <param name="OtherVersion">
/// The version of the other side if it is part of a transfer, to send along as well. Otherwise <c>null</c>.
/// </param>
public sealed record GetTransactionResponse(
    Guid Id,
    TransactionType Type,
    GetTransactionAccount Account,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long Amount,
    DateOnly Date,
    string? Title,
    NamedPayee? Payee,
    OtherAccount? OtherAccount,
    GetTransactionOtherSide? OtherSide,
    string? Description,
    GetTransactionRecurringTransaction? RecurringTransaction,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] uint Version,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] uint? OtherVersion);

/// <param name="Id">The Account's ID.</param>
/// <param name="Name">The Account's name.</param>
/// <param name="Currency">ISO 4217 code.</param>
public sealed record GetTransactionAccount(Guid Id, string Name, string Currency);

/// <param name="Id">The other side's ID.</param>
/// <param name="Date">Its own date, which can differ from the transaction's.</param>
/// <param name="Title">Its own title, which can differ from the transaction's.</param>
public sealed record GetTransactionOtherSide(Guid Id, DateOnly Date, string Title);

/// <param name="Id">The recurring transaction's ID.</param>
/// <param name="Title">Its own title, which the transaction's can differ from.</param>
public sealed record GetTransactionRecurringTransaction(Guid Id, string Title);
