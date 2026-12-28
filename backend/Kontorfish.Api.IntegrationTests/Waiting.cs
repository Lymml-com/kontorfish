using Kontorfish.Api.Common.Database;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.IntegrationTests;

/// <summary>Makes sure that requests overlap, instead of hoping that they do.</summary>
internal static class Waiting
{
    /// <summary>
    /// Returns once this many others wait for the locks of the current database transaction, directly or behind each other.
    /// Fails if one of the requests finishes instead.
    /// </summary>
    public static async Task UntilWaitingAsync(this KontorfishDbContext holder, CancellationToken ct, params Task[] requests)
    {
        for (var attempt = 0; attempt < 200; attempt++)
        {
            Assert.All(requests, request => Assert.False(request.IsCompleted, "It didn't wait."));
            var waiting = await holder.Database.SqlQuery<int>(
                $"""
                WITH RECURSIVE waiting(pid) AS (
                    SELECT pg_backend_pid()
                    UNION
                    SELECT locks.pid FROM pg_locks AS locks JOIN waiting ON waiting.pid = ANY (pg_blocking_pids(locks.pid))
                    WHERE NOT locks.granted)
                SELECT count(*)::int - 1 AS "Value" FROM waiting
                """).ToListAsync(ct);
            if (waiting[0] >= requests.Length)
            {
                return;
            }

            await Task.Delay(TimeSpan.FromMilliseconds(50), ct);
        }

        Assert.Fail("Not all of them wait.");
    }
}
