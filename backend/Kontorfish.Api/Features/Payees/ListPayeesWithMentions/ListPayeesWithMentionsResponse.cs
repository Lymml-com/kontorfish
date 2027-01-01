using System.Text.Json.Serialization;
using Kontorfish.Api.Common.Accounts;

namespace Kontorfish.Api.Features.Payees.ListPayeesWithMentions;

/// <param name="Payees">All payees of the Workspace, whatever the period, in no particular order.</param>
/// <param name="UnknownPayee">
/// What the expenses and income without a payee come to. <c>null</c> if nothing lacks a payee, whatever the period, not even a
/// recurring transaction.
/// </param>
public sealed record ListPayeesWithMentionsResponse(
    IReadOnlyList<PayeeWithMentions> Payees, UnknownPayeeInPeriod? UnknownPayee);

/// <summary>The unknown payee, which has no ID, name or version because it isn't a payee.</summary>
/// <param name="Totals">
/// The sums of the expenses and the income without a payee in the period, up to and including today and in all Accounts of the
/// Workspace: one entry for each currency, sorted by its code. Empty if no transaction counts.
/// </param>
/// <param name="CountedTransactions">How many transactions the totals count.</param>
public sealed record UnknownPayeeInPeriod(
    IReadOnlyList<PayeeTotal> Totals,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] int CountedTransactions);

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
    IReadOnlyList<PayeeTotal> Totals,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] int CountedTransactions,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] int TransactionCount,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] int RecurringTransactionCount,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] uint Version);
