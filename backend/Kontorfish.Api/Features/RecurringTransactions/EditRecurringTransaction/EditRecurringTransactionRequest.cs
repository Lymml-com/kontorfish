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
/// <param name="PayeeId">
/// Who is paid or who pays, as the ID of an existing payee. At most one of <c>payeeId</c>, <c>payeeName</c> and
/// <c>otherAccountId</c> can be given; without any, there is no payee.
/// </param>
/// <param name="PayeeName">
/// The same as a name. The API uses the payee that has this name, ignoring case and surrounding spaces, or creates it. It never
/// means an Account.
/// </param>
/// <param name="Description">Anything else the User wants to remember.</param>
/// <param name="ApplyTo">
/// Which transactions a new amount, title, payee or description applies to. Needed only if one of them changes and it has
/// created transactions that still exist and that the change could apply to, otherwise ignored. A new payee can't apply to
/// transfers, and to nothing already created if <paramref name="OtherAccountId"/> changes, too.
/// </param>
/// <param name="OtherAccountId">
/// Instead of a payee, another Account in the same Workspace with the same currency. Each day it is due, it then creates a
/// transfer: a transaction in its own Account and one with the opposite amount in the other Account. Adding, changing or
/// removing it applies only to transactions that it creates from now on, whatever <paramref name="ApplyTo"/> says.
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
    Guid? PayeeId = null,
    string? PayeeName = null,
    string? Description = null,
    ApplyTo? ApplyTo = null,
    Guid? OtherAccountId = null);
