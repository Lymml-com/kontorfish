using System.Text.Json.Serialization;
using Kontorfish.Api.Common.Accounts;

namespace Kontorfish.Api.Features.Payees.GetPayeeOverview;

/// <param name="Id">The payee's ID.</param>
/// <param name="Name">The payee's name, unique in the Workspace.</param>
/// <param name="Totals">
/// What went to the payee and came from it in the period, up to and including today and in all Accounts of the Workspace:
/// one entry for each currency, sorted by its code. Empty if no transaction counts.
/// </param>
/// <param name="RecurringTransactions">
/// Those that name the payee, whatever the period, which don't count towards the totals. The active ones first, the nearest next date at the top,
/// then the ended ones, the one that ended last at the top.
/// </param>
/// <param name="Upcoming">
/// The first 50 transactions after today that name the payee, whatever the period, from all Accounts of the Workspace, the
/// nearest day first. Within a day, the one entered last comes first.
/// </param>
/// <param name="MoreUpcoming">
/// If there are more upcoming transactions, where the next part starts: pass it to
/// <c>/payees/{payeeId}/transactions/more</c>. Otherwise <c>null</c>.
/// </param>
/// <param name="Transactions">
/// The first 50 in the period up to today, which are those that the totals count, the newest first. Within a day, the one entered last
/// comes first.
/// </param>
/// <param name="MoreTransactions">The same as <c>moreUpcoming</c>, for the transactions up to today. The next part takes the same period.</param>
public sealed record GetPayeeOverviewResponse(
    Guid Id,
    string Name,
    IReadOnlyList<PayeeTotal> Totals,
    IReadOnlyList<PayeeRecurringTransaction> RecurringTransactions,
    IReadOnlyList<PayeeTransaction> Upcoming,
    string? MoreUpcoming,
    IReadOnlyList<PayeeTransaction> Transactions,
    string? MoreTransactions);

/// <param name="Currency">ISO 4217 code of the currency of both sums.</param>
/// <param name="Expenses">The sum of the expenses in the currency's minor unit, without a sign: 0 or more.</param>
/// <param name="Income">The sum of the income in the currency's minor unit, 0 or more.</param>
public sealed record PayeeTotal(
    string Currency,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long Expenses,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long Income);

/// <param name="Id">The transaction's ID.</param>
/// <param name="Date">The calendar day it counts for.</param>
/// <param name="Amount">In the minor unit of the Account's currency, negative for an expense.</param>
/// <param name="Title">What the User recognises it by.</param>
/// <param name="Account">The Account it belongs to.</param>
/// <param name="RecurringTransactionId">The recurring transaction that created it, or <c>null</c> if there is none.</param>
public sealed record PayeeTransaction(
    Guid Id,
    DateOnly Date,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long Amount,
    string? Title,
    AccountOfTransaction Account,
    Guid? RecurringTransactionId);
