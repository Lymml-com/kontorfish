using System.Text.Json.Serialization;

namespace Kontorfish.Api.Features.Payees.GetPayeeOverview;

/// <param name="Id">The payee's ID.</param>
/// <param name="Name">The payee's name, unique in the Workspace.</param>
/// <param name="Totals">
/// What went to the payee and came from it, up to and including today and in all Accounts of the Workspace: one entry for
/// each currency, sorted by its code. Empty if no transaction counts yet.
/// </param>
/// <param name="RecurringTransactions">
/// Those that name the payee, which don't count towards the totals. The active ones first, the nearest next date at the top,
/// then the ended ones, the one that ended last at the top.
/// </param>
public sealed record GetPayeeOverviewResponse(
    Guid Id,
    string Name,
    IReadOnlyList<PayeeTotal> Totals,
    IReadOnlyList<PayeeRecurringTransaction> RecurringTransactions);

/// <param name="Currency">ISO 4217 code of the currency of both sums.</param>
/// <param name="Expenses">The sum of the expenses in the currency's minor unit, without a sign: 0 or more.</param>
/// <param name="Income">The sum of the income in the currency's minor unit, 0 or more.</param>
public sealed record PayeeTotal(
    string Currency,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long Expenses,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long Income);
