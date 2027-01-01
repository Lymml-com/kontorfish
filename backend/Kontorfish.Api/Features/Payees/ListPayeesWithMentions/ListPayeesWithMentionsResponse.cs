using System.Text.Json.Serialization;

namespace Kontorfish.Api.Features.Payees.ListPayeesWithMentions;

/// <param name="Payees">All payees of the Workspace, whatever the period, in no particular order.</param>
public sealed record ListPayeesWithMentionsResponse(IReadOnlyList<PayeeWithMentions> Payees);

/// <param name="Id">The payee's ID.</param>
/// <param name="Name">The payee's name, unique in the Workspace.</param>
/// <param name="Totals">
/// What went to the payee and came from it in the period, up to and including today and in all Accounts of the Workspace:
/// one entry for each currency, sorted by its code. Empty if no transaction counts.
/// </param>
/// <param name="CountedTransactions">How many transactions the totals count.</param>
/// <param name="TransactionCount">How many transactions name it, whatever the period and including upcoming ones.</param>
/// <param name="RecurringTransactionCount">How many recurring transactions name it, whatever the period and including ended ones.</param>
/// <param name="Version">To send along when merging it, which fails if it has changed since.</param>
public sealed record PayeeWithMentions(
    Guid Id,
    string Name,
    IReadOnlyList<PayeeTotalInPeriod> Totals,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] int CountedTransactions,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] int TransactionCount,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] int RecurringTransactionCount,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] uint Version);

/// <param name="Currency">ISO 4217 code of the currency of both sums.</param>
/// <param name="Expenses">The sum of the expenses in the currency's minor unit, without a sign: 0 or more.</param>
/// <param name="Income">The sum of the income in the currency's minor unit, 0 or more.</param>
public sealed record PayeeTotalInPeriod(
    string Currency,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long Expenses,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long Income);
