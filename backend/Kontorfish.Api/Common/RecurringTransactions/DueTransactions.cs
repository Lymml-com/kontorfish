using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.TimeZones;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Common.RecurringTransactions;

/// <summary>The only place that creates the transactions of a recurring one and moves on to its next date (ADR 0015).</summary>
public static class DueTransactions
{
    /// <summary>
    /// Creates and saves everything that is due, while no one else can change the recurring transaction. Does nothing if it
    /// no longer exists.
    /// </summary>
    /// <param name="db">Must not track the recurring transaction yet, see <see cref="LockRecurringTransactionAsync"/>.</param>
    /// <param name="id">The recurring transaction's ID.</param>
    /// <param name="time">Tells the time once the lock is held, because waiting for it can take until the next day.</param>
    /// <param name="cancellationToken">Cancels waiting and saving.</param>
    public static async Task CreateDueAsync(
        this KontorfishDbContext db, Guid id, TimeProvider time, CancellationToken cancellationToken)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        if (await db.LockRecurringTransactionAsync(id, cancellationToken) is { } recurring)
        {
            db.CreateDue(recurring, time.GetUtcNow());
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
    }

    /// <summary>
    /// Adds a transaction for every date up to and including today that hasn't been handled, and moves on to the next date.
    /// The caller saves both together, and holds the lock unless the recurring transaction is new.
    /// </summary>
    /// <param name="db">Has to track the recurring transaction.</param>
    /// <param name="recurring">The recurring transaction, whose time zone decides which day is today.</param>
    /// <param name="now">The current moment.</param>
    public static void CreateDue(this KontorfishDbContext db, RecurringTransaction recurring, DateTimeOffset now)
    {
        var today = TimeZoneInfo.FindSystemTimeZoneById(recurring.TimeZone).DayAt(now);
        while (recurring.NextDate <= today && !recurring.IsEnded)
        {
            db.Transactions.Add(new Transaction
            {
                AccountId = recurring.AccountId,
                RecurringTransactionId = recurring.Id,
                Type = TransactionType.Ordinary,
                Date = recurring.NextDate,
                Amount = recurring.Amount,
                Currency = recurring.Currency,
                Title = recurring.Title,
                Payee = recurring.Payee,
                Description = recurring.Description,
                CreatedAt = now.ToUniversalTime(),
                TimeZone = recurring.TimeZone,
            });
            recurring.MoveOn();
        }
    }

    /// <summary>
    /// Reads the recurring transaction, or <c>null</c> if it doesn't exist, and keeps everyone else from changing it until
    /// the current database transaction ends. Waits if someone else holds the lock.
    /// </summary>
    /// <remarks>
    /// Begin a database transaction first. If <paramref name="db"/> already tracks the recurring transaction, EF Core keeps
    /// the old values instead of those read here, so read it with <c>AsNoTracking</c> before.
    /// </remarks>
    public static async Task<RecurringTransaction?> LockRecurringTransactionAsync(
        this KontorfishDbContext db, Guid id, CancellationToken cancellationToken)
    {
        var found = await db.RecurringTransactions
            .FromSql($"""SELECT * FROM "RecurringTransactions" WHERE "Id" = {id} FOR UPDATE""")
            .ToListAsync(cancellationToken);
        return found.SingleOrDefault();
    }
}
