using Kontorfish.Api.Common.Database;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace Kontorfish.Api.Common.Accounts;

/// <summary>Changes everything that names a payee: transactions and recurring transactions (ADR 0020).</summary>
public static class PayeeMentions
{
    /// <summary>
    /// Begins a database transaction that holds the locks on everything that names these payees and on the payees of the
    /// Workspace, so that until it ends no one else can add, change or remove a mention of them.
    /// </summary>
    /// <param name="db">Must not be in a database transaction, because this can begin several until one gets all locks.</param>
    /// <param name="workspaceId">The Workspace of the payees.</param>
    /// <param name="payeeIds">The payees whose mentions are going to change.</param>
    /// <param name="cancellationToken">Cancels waiting.</param>
    public static async Task<IDbContextTransaction> BeginWithLockedMentionsAsync(
        this KontorfishDbContext db, Guid workspaceId, IReadOnlyCollection<Guid> payeeIds, CancellationToken cancellationToken)
    {
        Guid[] ids = [.. payeeIds];
        while (true)
        {
            var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
            try
            {
                await db.LockMentionsAsync(ids, cancellationToken);
                await db.LockPayeesAsync([workspaceId], cancellationToken);
                if (await db.TryLockMentionsAsync(ids, cancellationToken))
                {
                    return transaction;
                }
            }
            catch
            {
                await transaction.DisposeAsync();
                throw;
            }

            // Someone uses a mention that was added while this waited, and may need the payees next. Waiting for them now would
            // block both, so let go of everything and wait for them in the usual order.
            await transaction.DisposeAsync();
        }
    }

    /// <summary>
    /// Changes the versions of everything that names the payee, so that forms opened before can't bring its old name back. The
    /// caller holds the locks of <see cref="BeginWithLockedMentionsAsync"/>.
    /// </summary>
    public static async Task MarkMentionsAsChangedAsync(
        this KontorfishDbContext db, Guid payeeId, CancellationToken cancellationToken)
    {
        // The database gives a row a new version even if its values stay the same.
        await db.RecurringTransactions
            .Where(recurring => recurring.PayeeId == payeeId)
            .ExecuteUpdateAsync(
                update => update.SetProperty(recurring => recurring.PayeeId, recurring => recurring.PayeeId), cancellationToken);
        await db.Transactions
            .Where(transaction => transaction.PayeeId == payeeId)
            .ExecuteUpdateAsync(
                update => update.SetProperty(transaction => transaction.PayeeId, transaction => transaction.PayeeId),
                cancellationToken);
    }

    /// <summary>
    /// Makes everything that names the payee name another one in the same Workspace, which also changes the versions. The caller
    /// holds the locks of <see cref="BeginWithLockedMentionsAsync"/> for the first payee.
    /// </summary>
    public static async Task MoveMentionsAsync(
        this KontorfishDbContext db, Guid fromPayeeId, Guid toPayeeId, CancellationToken cancellationToken)
    {
        await db.RecurringTransactions
            .Where(recurring => recurring.PayeeId == fromPayeeId)
            .ExecuteUpdateAsync(update => update.SetProperty(recurring => recurring.PayeeId, toPayeeId), cancellationToken);
        await db.Transactions
            .Where(transaction => transaction.PayeeId == fromPayeeId)
            .ExecuteUpdateAsync(update => update.SetProperty(transaction => transaction.PayeeId, toPayeeId), cancellationToken);
    }

    /// <summary>Recurring transactions before transactions, and each by ID, like everyone else who locks several.</summary>
    private static async Task LockMentionsAsync(this KontorfishDbContext db, Guid[] payeeIds, CancellationToken cancellationToken)
    {
        await db.Database.ExecuteSqlAsync(
            $"""SELECT 1 FROM "RecurringTransactions" WHERE "PayeeId" = ANY ({payeeIds}) ORDER BY "Id" FOR UPDATE""",
            cancellationToken);
        await db.Database.ExecuteSqlAsync(
            $"""SELECT 1 FROM "Transactions" WHERE "PayeeId" = ANY ({payeeIds}) ORDER BY "Id" FOR UPDATE""", cancellationToken);
    }

    /// <summary>Locks the mentions, including new ones, without waiting. Returns whether it got all of them.</summary>
    private static async Task<bool> TryLockMentionsAsync(
        this KontorfishDbContext db, Guid[] payeeIds, CancellationToken cancellationToken)
    {
        // The recurring transactions first: once they are locked, the worker can't add transactions.
        var gotRecurring = await db.Database.SqlQuery<bool>(
            $"""
            SELECT (SELECT count(*) FROM (
                SELECT 1 FROM "RecurringTransactions" WHERE "PayeeId" = ANY ({payeeIds}) FOR UPDATE SKIP LOCKED) AS locked)
                = (SELECT count(*) FROM "RecurringTransactions" WHERE "PayeeId" = ANY ({payeeIds})) AS "Value"
            """).ToListAsync(cancellationToken);
        if (gotRecurring is not [true])
        {
            return false;
        }

        var gotTransactions = await db.Database.SqlQuery<bool>(
            $"""
            SELECT (SELECT count(*) FROM (
                SELECT 1 FROM "Transactions" WHERE "PayeeId" = ANY ({payeeIds}) FOR UPDATE SKIP LOCKED) AS locked)
                = (SELECT count(*) FROM "Transactions" WHERE "PayeeId" = ANY ({payeeIds})) AS "Value"
            """).ToListAsync(cancellationToken);
        return gotTransactions is [true];
    }
}
