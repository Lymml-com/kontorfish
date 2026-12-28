using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.TimeZones;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Payees.GetPayeeOverview;

public sealed class GetPayeeOverviewHandler(KontorfishDbContext db, TimeProvider time)
{
    /// <summary>Returns <c>null</c> if the payee doesn't exist or the User can't reach its Workspace.</summary>
    public async Task<GetPayeeOverviewResponse?> HandleAsync(
        Guid userId, Guid payeeId, string? timeZone, CancellationToken cancellationToken)
    {
        var today = TimeZoneName.FindOrUtc(timeZone).DayAt(time.GetUtcNow());
        // Only expenses and income have a payee, so neither transfers nor opening transactions have to be left out.
        var transactions = db.Transactions.Where(transaction => transaction.PayeeId == payeeId);
        var upcomingPart = transactions.FirstPartOfPayee(db, upcoming: true, today);
        var transactionsPart = transactions.FirstPartOfPayee(db, upcoming: false, today);
        // One SQL statement, so that the totals always match the transactions.
        var found = await db.PayeesOf(userId)
            .Where(payee => payee.Id == payeeId)
            .Select(payee => new
            {
                payee.Id,
                payee.Name,
                Totals = transactions
                    // The same comparison as in Balances.IsUpcoming, which can't be translated to SQL.
                    .Where(transaction => transaction.Date <= today)
                    .GroupBy(transaction => transaction.Currency)
                    .OrderBy(inCurrency => inCurrency.Key)
                    .Select(inCurrency => new PayeeTotal(
                        inCurrency.Key,
                        inCurrency.Sum(transaction => transaction.Amount < 0 ? -transaction.Amount : 0),
                        inCurrency.Sum(transaction => transaction.Amount > 0 ? transaction.Amount : 0)))
                    .ToList(),
                Upcoming = upcomingPart.ToList(),
                Transactions = transactionsPart.ToList(),
            })
            .SingleOrDefaultAsync(cancellationToken);
        if (found is null)
        {
            return null;
        }

        // A query of its own, because joining them to the totals would multiply the rows.
        var recurringTransactions = await db.ReadRecurringTransactionsOfAsync(payeeId, cancellationToken);
        var (upcoming, moreUpcoming) = TransactionPosition.Split(found.Upcoming, loaded => loaded.PositionIn(upcoming: true));
        var (listed, moreTransactions) = TransactionPosition.Split(found.Transactions, loaded => loaded.PositionIn(upcoming: false));
        return new GetPayeeOverviewResponse(
            found.Id,
            found.Name,
            found.Totals,
            recurringTransactions,
            [.. upcoming.Select(Listed)],
            moreUpcoming,
            [.. listed.Select(Listed)],
            moreTransactions);
    }

    private static PayeeTransaction Listed(LoadedPayeeTransaction loaded) =>
        new(loaded.Id, loaded.Date, loaded.Amount, loaded.Title, loaded.Account, loaded.RecurringTransactionId);
}
