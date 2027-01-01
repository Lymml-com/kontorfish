using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Kontorfish.Api.Common.TimeZones;
using Kontorfish.Api.Common.Workspaces;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Payees.ListPayeesWithMentions;

public sealed class ListPayeesWithMentionsHandler(KontorfishDbContext db, TimeProvider time)
{
    /// <summary>The period limits the totals and what they count, but not the numbers of what names each payee.</summary>
    public async Task<Results<Ok<ListPayeesWithMentionsResponse>, NotFound, InvalidInput>> HandleAsync(
        Guid userId, Guid? workspaceId, string? timeZone, Period period, CancellationToken cancellationToken)
    {
        if (await db.FindWorkspaceAsync(userId, workspaceId, cancellationToken) is not { } foundWorkspaceId)
        {
            return TypedResults.NotFound();
        }

        if (period.Error is { } error)
        {
            return new InvalidInput(error);
        }

        var today = TimeZoneName.FindOrUtc(timeZone).DayAt(time.GetUtcNow());
        // The same comparison as in Balances.IsUpcoming, which can't be translated to SQL.
        var counted = db.Transactions.In(period).Where(transaction => transaction.Date <= today);
        return TypedResults.Ok(new ListPayeesWithMentionsResponse(await db.Payees
            .Where(payee => payee.WorkspaceId == foundWorkspaceId)
            .Select(payee => new PayeeWithMentions(
                payee.Id,
                payee.Name,
                // The same sums as in TotalsUpTo, which can't be translated to SQL for a payee that the query itself finds.
                counted
                    .Where(transaction => transaction.PayeeId == payee.Id)
                    .GroupBy(transaction => transaction.Currency)
                    .OrderBy(inCurrency => inCurrency.Key)
                    .Select(inCurrency => new PayeeTotal(
                        inCurrency.Key,
                        inCurrency.Sum(transaction => transaction.Amount < 0 ? -transaction.Amount : 0),
                        inCurrency.Sum(transaction => transaction.Amount > 0 ? transaction.Amount : 0)))
                    .ToList(),
                counted.Count(transaction => transaction.PayeeId == payee.Id),
                db.Transactions.Count(transaction => transaction.PayeeId == payee.Id),
                db.RecurringTransactions.Count(recurring => recurring.PayeeId == payee.Id),
                payee.Version))
            .ToListAsync(cancellationToken)));
    }
}
