using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.Common.TimeZones;
using Kontorfish.Api.Common.Workspaces;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Payees.GetUnknownPayeeOverview;

public sealed class GetUnknownPayeeOverviewHandler(KontorfishDbContext db, TimeProvider time)
{
    /// <summary>The period limits only what has happened, not the upcoming and the recurring transactions.</summary>
    public async Task<Results<Ok<GetUnknownPayeeOverviewResponse>, NotFound, InvalidInput>> HandleAsync(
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
        var transactions = db.TransactionsOfUnknownPayeeIn(foundWorkspaceId);
        var recurringTransactions = db.RecurringTransactionsOfUnknownPayeeIn(foundWorkspaceId);
        var upcomingPart = transactions.FirstPartOfPayee(db, upcoming: true, today);
        var inPeriod = transactions.In(period);
        var transactionsPart = inPeriod.FirstPartOfPayee(db, upcoming: false, today);
        var totals = inPeriod.TotalsUpTo(today);
        // One SQL statement, so that the totals always match the transactions.
        var found = await db.Workspaces
            .Where(workspace => workspace.Id == foundWorkspaceId)
            .Select(workspace => new
            {
                HasTransactions = transactions.Any(),
                Totals = totals.ToList(),
                Upcoming = upcomingPart.ToList(),
                Transactions = transactionsPart.ToList(),
            })
            .SingleAsync(cancellationToken);

        // A query of its own, because joining them to the totals would multiply the rows.
        var recurring = await recurringTransactions.ReadForPayeeAsync(db, cancellationToken);
        var (upcoming, moreUpcoming) = TransactionPosition.Split(found.Upcoming, loaded => loaded.PositionIn(upcoming: true));
        var (listed, moreTransactions) = TransactionPosition.Split(found.Transactions, loaded => loaded.PositionIn(upcoming: false));
        return TypedResults.Ok(new GetUnknownPayeeOverviewResponse(
            found.HasTransactions || recurring.Count > 0,
            found.Totals,
            recurring,
            [.. upcoming.Select(PayeeTransaction.From)],
            moreUpcoming,
            [.. listed.Select(PayeeTransaction.From)],
            moreTransactions));
    }
}
