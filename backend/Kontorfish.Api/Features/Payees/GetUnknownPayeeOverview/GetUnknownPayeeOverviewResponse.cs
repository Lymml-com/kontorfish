using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.RecurringTransactions;

namespace Kontorfish.Api.Features.Payees.GetUnknownPayeeOverview;

/// <param name="Exists">
/// Whether at least one expense, income or recurring transaction in the Workspace names no payee, whatever the period.
/// Transfers and starting balances never count as such, here and in everything below.
/// </param>
/// <param name="Totals">
/// The expenses and income without a payee in the period, up to and including today and in all Accounts of the Workspace:
/// one entry for each currency, sorted by its code. Empty if no transaction counts.
/// </param>
/// <param name="RecurringTransactions">
/// Those without a payee, whatever the period, which don't count towards the totals. The active ones first, the nearest next
/// date at the top, then the ended ones, the one that ended last at the top.
/// </param>
/// <param name="Upcoming">
/// The first 50 transactions after today without a payee, whatever the period, from all Accounts of the Workspace, the
/// nearest day first. Within a day, the one entered last comes first.
/// </param>
/// <param name="MoreUpcoming">
/// If there are more upcoming transactions, where the next part starts: pass it to
/// <c>/payees/unknown/transactions/more</c>. Otherwise <c>null</c>.
/// </param>
/// <param name="Transactions">
/// The first 50 in the period up to today, which are those that the totals count, the newest first. Within a day, the one
/// entered last comes first.
/// </param>
/// <param name="MoreTransactions">
/// The same as <c>moreUpcoming</c>, for the transactions up to today. The next part takes the same period.
/// </param>
public sealed record GetUnknownPayeeOverviewResponse(
    bool Exists,
    IReadOnlyList<PayeeTotal> Totals,
    IReadOnlyList<PayeeRecurringTransaction> RecurringTransactions,
    IReadOnlyList<PayeeTransaction> Upcoming,
    string? MoreUpcoming,
    IReadOnlyList<PayeeTransaction> Transactions,
    string? MoreTransactions);
