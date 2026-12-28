using System.Text.Json.Serialization;
using Kontorfish.Api.Common.RecurringTransactions;

namespace Kontorfish.Api.Features.RecurringTransactions.CreateRecurringTransaction;

/// <param name="Amount">In the minor unit of the Account's currency, negative for an expense.</param>
/// <param name="Title">What the User recognises it and its transactions by.</param>
/// <param name="IntervalCount">It repeats every this many units, from 1 to 100.</param>
/// <param name="IntervalUnit">What <paramref name="IntervalCount"/> counts.</param>
/// <param name="FirstDate">The first day it is due, from today up to 10 years after today.</param>
/// <param name="TimeZone">
/// IANA name of the User's time zone, such as <c>Europe/Berlin</c>. It decides which day is today, now and whenever the
/// recurring transaction is due.
/// </param>
/// <param name="EndDate">The last day it can be due, or <c>null</c> if it goes on.</param>
/// <param name="PayeeId">
/// Who is paid or who pays, as the ID of an existing payee. At most one of <c>payeeId</c>, <c>payeeName</c> and
/// <c>otherAccountId</c> can be given; without any, there is no payee.
/// </param>
/// <param name="PayeeName">
/// The same as a name. The API uses the payee that has this name, ignoring case and surrounding spaces, or creates it. It never
/// means an Account.
/// </param>
/// <param name="Description">Anything else the User wants to remember.</param>
/// <param name="OtherAccountId">
/// Instead of a payee, another Account in the same Workspace with the same currency. Each day it is due, it then creates a
/// transfer: a transaction in its own Account and one with the opposite amount in the other Account.
/// </param>
public sealed record CreateRecurringTransactionRequest(
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long? Amount,
    string? Title,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long? IntervalCount,
    IntervalUnit? IntervalUnit,
    DateOnly? FirstDate,
    string TimeZone,
    DateOnly? EndDate = null,
    Guid? PayeeId = null,
    string? PayeeName = null,
    string? Description = null,
    Guid? OtherAccountId = null);
