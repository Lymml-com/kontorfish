using System.Text.Json.Serialization;
using Kontorfish.Api.Common.RecurringTransactions;

namespace Kontorfish.Api.Features.RecurringTransactions.EditRecurringTransaction;

/// <summary>
/// Replaces everything that a User can change, so what is left out is removed. Its time zone stays the one it was created
/// with and decides which day is today. If it creates transfers, it also keeps the other Account.
/// </summary>
/// <param name="AccountId">
/// The Account it adds transactions to from now on: the same as before, or another one in the same Workspace with the same
/// currency. It can't be the other Account of its transfers.
/// </param>
/// <param name="Version">
/// The version that was read before editing. If the recurring transaction has changed since, also because it was due, the API
/// answers 409 and saves nothing.
/// </param>
/// <param name="Amount">In the minor unit of the Account's currency, negative for an expense.</param>
/// <param name="Title">What the User recognises it and its transactions by.</param>
/// <param name="IntervalCount">It repeats every this many units, from 1 to 100.</param>
/// <param name="IntervalUnit">What <paramref name="IntervalCount"/> counts.</param>
/// <param name="NextDate">
/// The next day it is due. If changed, it has to be from today up to 10 years after today and after the last day already
/// handled. An ended one that continues also needs one from today on.
/// </param>
/// <param name="EndDate">The last day it can be due, or <c>null</c> if it goes on. Before the next date, it ends it.</param>
/// <param name="Payee">Who is paid or who pays. If it creates transfers, there can't be one.</param>
/// <param name="Description">Anything else the User wants to remember.</param>
/// <param name="ApplyTo">
/// Which transactions a new amount, title, payee or description applies to. Needed only if one of them changes and it has
/// created transactions that still exist and that the change could apply to, otherwise ignored. A new payee can't apply to
/// transfers.
/// </param>
// Without JsonRequired, a missing version would become 0.
public sealed record EditRecurringTransactionRequest(
    Guid AccountId,
    [property: JsonRequired, JsonNumberHandling(JsonNumberHandling.Strict)] uint Version,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long? Amount,
    string? Title,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long? IntervalCount,
    IntervalUnit? IntervalUnit,
    DateOnly? NextDate,
    DateOnly? EndDate = null,
    string? Payee = null,
    string? Description = null,
    ApplyTo? ApplyTo = null);
