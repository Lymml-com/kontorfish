using Kontorfish.Api.Common.Database;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Worker;

public static class DueRecurringTransactions
{
    /// <summary>The difference to UTC where a day begins first.</summary>
    private static readonly TimeSpan FurthestAhead = TimeSpan.FromHours(14);

    /// <summary>
    /// The IDs of the recurring transactions that are due somewhere in the world, the longest due first. Whether one is due
    /// in its own time zone is decided when its transactions are created.
    /// </summary>
    public static Task<List<Guid>> FindPossiblyDueAsync(
        this KontorfishDbContext db, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var latestToday = DateOnly.FromDateTime(now.UtcDateTime + FurthestAhead);
        return db.RecurringTransactions
            .Where(recurring => recurring.NextDate <= latestToday)
            .Where(recurring => recurring.EndDate == null || recurring.NextDate <= recurring.EndDate)
            .OrderBy(recurring => recurring.NextDate)
            .Select(recurring => recurring.Id)
            .ToListAsync(cancellationToken);
    }
}
