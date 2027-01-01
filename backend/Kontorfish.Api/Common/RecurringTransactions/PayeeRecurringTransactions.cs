using System.Text.Json.Serialization;
using Kontorfish.Api.Common.Database;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Common.RecurringTransactions;

/// <param name="Id">The recurring transaction's ID.</param>
/// <param name="Account">The Account it adds transactions to.</param>
/// <param name="Amount">In the minor unit of the Account's currency, negative for an expense.</param>
/// <param name="Title">What the User recognises it by.</param>
/// <param name="IntervalCount">It repeats every this many units.</param>
/// <param name="IntervalUnit">What <paramref name="IntervalCount"/> counts.</param>
/// <param name="NextDate">The next day it is due. If it has ended, it isn't due on that day any more.</param>
/// <param name="EndDate">The last day it can be due, or <c>null</c> if it goes on.</param>
/// <param name="IsEnded">Whether its next date would be after its end date.</param>
public sealed record PayeeRecurringTransaction(
    Guid Id,
    PayeeRecurringTransactionAccount Account,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long Amount,
    string Title,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] int IntervalCount,
    IntervalUnit IntervalUnit,
    DateOnly NextDate,
    DateOnly? EndDate,
    bool IsEnded);

/// <param name="Id">The Account's ID.</param>
/// <param name="Name">The Account's name.</param>
/// <param name="Currency">ISO 4217 code.</param>
public sealed record PayeeRecurringTransactionAccount(Guid Id, string Name, string Currency);

public static class PayeeRecurringTransactions
{
    /// <summary>Reads them as a payee's page lists them, in their order.</summary>
    /// <param name="recurringTransactions">Those of one payee that the User can reach.</param>
    /// <param name="db">Where to look up their Accounts.</param>
    /// <param name="cancellationToken">Cancels reading.</param>
    public static async Task<IReadOnlyList<PayeeRecurringTransaction>> ReadForPayeeAsync(
        this IQueryable<RecurringTransaction> recurringTransactions, KontorfishDbContext db, CancellationToken cancellationToken)
    {
        var found = await recurringTransactions
            .AsNoTracking()
            .Join(
                db.Accounts,
                recurring => recurring.AccountId,
                account => account.Id,
                (recurring, account) => new { Recurring = recurring, account.Name })
            .ToListAsync(cancellationToken);
        return
        [
            .. found
                .InListOrder(item => item.Recurring)
                .Select(item => new PayeeRecurringTransaction(
                    item.Recurring.Id,
                    new PayeeRecurringTransactionAccount(item.Recurring.AccountId, item.Name, item.Recurring.Currency),
                    item.Recurring.Amount,
                    item.Recurring.Title,
                    item.Recurring.IntervalCount,
                    item.Recurring.IntervalUnit,
                    item.Recurring.NextDate,
                    item.Recurring.EndDate,
                    item.Recurring.IsEnded)),
        ];
    }
}
