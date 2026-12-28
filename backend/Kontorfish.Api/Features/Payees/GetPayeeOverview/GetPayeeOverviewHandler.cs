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
        var found = await db.PayeesOf(userId)
            .Where(payee => payee.Id == payeeId)
            .Select(payee => new
            {
                payee.Id,
                payee.Name,
                Totals = db.Transactions
                    // The same comparison as in Balances.IsUpcoming, which can't be translated to SQL.
                    .Where(transaction => transaction.PayeeId == payee.Id && transaction.Date <= today)
                    .GroupBy(transaction => transaction.Currency)
                    .OrderBy(inCurrency => inCurrency.Key)
                    .Select(inCurrency => new PayeeTotal(
                        inCurrency.Key,
                        inCurrency.Sum(transaction => transaction.Amount < 0 ? -transaction.Amount : 0),
                        inCurrency.Sum(transaction => transaction.Amount > 0 ? transaction.Amount : 0)))
                    .ToList(),
            })
            .SingleOrDefaultAsync(cancellationToken);
        if (found is null)
        {
            return null;
        }

        // A query of its own, because joining them to the totals would multiply the rows.
        var recurringTransactions = await db.ReadRecurringTransactionsOfAsync(payeeId, cancellationToken);
        return new GetPayeeOverviewResponse(found.Id, found.Name, found.Totals, recurringTransactions);
    }
}
