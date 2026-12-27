using System.Text.Json.Serialization;
using Kontorfish.Api.Common.RecurringTransactions;

namespace Kontorfish.Api.Features.RecurringTransactions.GetRecurringTransaction;

/// <param name="Id">The recurring transaction's ID.</param>
/// <param name="Account">The Account it adds transactions to.</param>
/// <param name="Amount">In the minor unit of the Account's currency, negative for an expense.</param>
/// <param name="Title">What the User recognises it and its transactions by.</param>
/// <param name="Payee">Who is paid or who pays, if the User has entered it.</param>
/// <param name="Description">Anything else the User wanted to remember.</param>
/// <param name="IntervalCount">It repeats every this many units.</param>
/// <param name="IntervalUnit">What <paramref name="IntervalCount"/> counts.</param>
/// <param name="NextDate">The next day it is due. If that is after the end date, it has ended.</param>
/// <param name="OriginalDay">
/// The day of the month, from 1 to 31, that later dates return to. The next date is earlier in a month that doesn't have it.
/// </param>
/// <param name="EndDate">The last day it can be due, or <c>null</c> if it goes on.</param>
public sealed record GetRecurringTransactionResponse(
    Guid Id,
    GetRecurringTransactionAccount Account,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long Amount,
    string Title,
    string? Payee,
    string? Description,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] int IntervalCount,
    IntervalUnit IntervalUnit,
    DateOnly NextDate,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] int OriginalDay,
    DateOnly? EndDate);

/// <param name="Id">The Account's ID.</param>
/// <param name="Name">The Account's name.</param>
/// <param name="Currency">ISO 4217 code.</param>
public sealed record GetRecurringTransactionAccount(Guid Id, string Name, string Currency);
