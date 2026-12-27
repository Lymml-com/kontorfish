using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.TimeZones;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Worker;

public static class DueRecurringTransactions
{
    /// <summary>The difference to UTC where a day begins first.</summary>
    private static readonly TimeSpan FurthestAhead = TimeSpan.FromHours(14);

    /// <summary>
    /// The IDs of the recurring transactions that are due in their own time zone, the longest due first. One whose time zone
    /// is unknown counts as due, so that it fails when its transactions are created instead of never being noticed.
    /// </summary>
    public static async Task<List<Guid>> FindDueAsync(
        this KontorfishDbContext db, DateTimeOffset now, CancellationToken cancellationToken)
    {
        // Only .NET decides when a day begins, so the query narrows it down to what is due somewhere in the world.
        var latestToday = DateOnly.FromDateTime(now.UtcDateTime + FurthestAhead);
        var candidates = await db.RecurringTransactions
            .Where(recurring => recurring.NextDate <= latestToday)
            .Where(recurring => recurring.EndDate == null || recurring.NextDate <= recurring.EndDate)
            .OrderBy(recurring => recurring.NextDate)
            .Select(recurring => new { recurring.Id, recurring.NextDate, recurring.TimeZone })
            .ToListAsync(cancellationToken);
        return
        [
            .. candidates
                .Where(recurring => !TimeZoneInfo.TryFindSystemTimeZoneById(recurring.TimeZone, out var timeZone)
                    || recurring.NextDate <= timeZone.DayAt(now))
                .Select(recurring => recurring.Id),
        ];
    }
}
