using System.Text.Json.Serialization;
using Kontorfish.Api.Common.RecurringTransactions;

namespace Kontorfish.Api.Features.RecurringTransactions.EditRecurringTransaction;

/// <summary>
/// Replaces everything that a User can change, so what is left out is removed. Its time zone stays the one it was created
/// with and decides which day is today.
/// </summary>
/// <param name="AccountId">
/// The Account it adds transactions to from now on: the same as before, or another one in the same Workspace with the same
/// currency.
/// </param>
/// <param name="Amount">In the minor unit of the Account's currency, negative for an expense.</param>
/// <param name="Title">What the User recognises it and its transactions by.</param>
/// <param name="IntervalCount">It repeats every this many units, from 1 to 100.</param>
/// <param name="IntervalUnit">What <paramref name="IntervalCount"/> counts.</param>
/// <param name="NextDate">
/// The next day it is due. If changed, it has to be from today up to 10 years after today and after the last day already
/// handled. An ended one that continues also needs one from today on.
/// </param>
/// <param name="ShownNextDate">
/// The next date the User saw before their changes. If it is the same as <paramref name="NextDate"/> but has been handled
/// since, the recurring transaction goes on with the date after it. Without it, the current next date counts.
/// </param>
/// <param name="ShownOriginalDay">
/// The original day that came with <paramref name="ShownNextDate"/>. If the User keeps that next date, it applies again, even
/// if another edit has changed both since. Without it, or if it doesn't fit the next date, the current one counts.
/// </param>
/// <param name="EndDate">The last day it can be due, or <c>null</c> if it goes on. Before the next date, it ends it.</param>
/// <param name="Payee">Who is paid or who pays.</param>
/// <param name="Description">Anything else the User wants to remember.</param>
/// <param name="ApplyTo">
/// Which transactions a new amount, title, payee or description applies to. Needed only if one of them changes and it has
/// created transactions that still exist, otherwise ignored.
/// </param>
public sealed record EditRecurringTransactionRequest(
    Guid AccountId,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long? Amount,
    string? Title,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long? IntervalCount,
    IntervalUnit? IntervalUnit,
    DateOnly? NextDate,
    DateOnly? ShownNextDate = null,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] int? ShownOriginalDay = null,
    DateOnly? EndDate = null,
    string? Payee = null,
    string? Description = null,
    ApplyTo? ApplyTo = null);
