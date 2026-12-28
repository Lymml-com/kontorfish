using System.Text.Json.Serialization;
using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.RecurringTransactions;

namespace Kontorfish.Api.Features.RecurringTransactions.ListRecurringTransactions;

/// <param name="RecurringTransactions">
/// The active ones first, the nearest next date at the top, then the ended ones, the one that ended last at the top.
/// </param>
public sealed record ListRecurringTransactionsResponse(IReadOnlyList<ListedRecurringTransaction> RecurringTransactions);

/// <param name="Id">The recurring transaction's ID.</param>
/// <param name="Account">The Account it adds transactions to.</param>
/// <param name="Amount">In the minor unit of the Account's currency, negative for an expense.</param>
/// <param name="Title">What the User recognises it by.</param>
/// <param name="Payee">Who is paid or who pays, if the User has entered it.</param>
/// <param name="OtherAccount">
/// If it creates transfers, where the money goes to or, if the amount is positive, comes from. Otherwise <c>null</c>.
/// </param>
/// <param name="IntervalCount">It repeats every this many units.</param>
/// <param name="IntervalUnit">What <paramref name="IntervalCount"/> counts.</param>
/// <param name="NextDate">The next day it is due. If it has ended, it isn't due on that day any more.</param>
/// <param name="EndDate">The last day it can be due, or <c>null</c> if it goes on.</param>
/// <param name="IsEnded">Whether its next date would be after its end date.</param>
public sealed record ListedRecurringTransaction(
    Guid Id,
    RecurringTransactionAccount Account,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long Amount,
    string Title,
    NamedPayee? Payee,
    OtherAccount? OtherAccount,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] int IntervalCount,
    IntervalUnit IntervalUnit,
    DateOnly NextDate,
    DateOnly? EndDate,
    bool IsEnded);

/// <param name="Id">The Account's ID.</param>
/// <param name="Name">The Account's name.</param>
/// <param name="Currency">ISO 4217 code.</param>
public sealed record RecurringTransactionAccount(Guid Id, string Name, string Currency);
