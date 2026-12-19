using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace Kontorfish.Api.Common.Database;

internal static class LockedTransaction
{
    /// <summary>
    /// Begins a transaction that holds one of the <see cref="AdvisoryLocks"/> until it ends, so that only one at a
    /// time gets past this call, across all containers on the database.
    /// </summary>
    public static async Task<IDbContextTransaction> BeginLockedTransactionAsync(this KontorfishDbContext db, long key, CancellationToken cancellationToken)
    {
        var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock({key})", cancellationToken);
            return transaction;
        }
        catch
        {
            await transaction.DisposeAsync();
            throw;
        }
    }
}
