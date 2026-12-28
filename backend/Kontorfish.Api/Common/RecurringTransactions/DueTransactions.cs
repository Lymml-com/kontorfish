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
            await db.CreateDueAsync(recurring, time.GetUtcNow(), cancellationToken);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
    }

    /// <summary>
    /// Throws if no transaction can be created at all, for example because the database is read-only. Saves one that has
    /// nothing to do with the recurring transactions and always rolls it back, so nobody ever sees it.
    /// </summary>
    /// <param name="db">Should be a new one, because it saves everything it tracks.</param>
    /// <param name="ids">Recurring transactions, of which at least one exists. The attempt uses the Account of one of them.</param>
    /// <param name="cancellationToken">Cancels the attempt.</param>
    public static async Task EnsureTransactionsCanBeCreatedAsync(
        this KontorfishDbContext db, IReadOnlyCollection<Guid> ids, CancellationToken cancellationToken)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var account = await db.Accounts
            .Where(a => db.RecurringTransactions.Any(recurring => ids.Contains(recurring.Id) && recurring.AccountId == a.Id))
            .OrderBy(a => a.Id)
            .Select(a => new { a.Id, a.Currency })
            .FirstAsync(cancellationToken);
        // Fixed values, because those of a broken recurring transaction could be what is wrong with it.
        db.Transactions.Add(new Transaction
        {
            AccountId = account.Id,
            Type = TransactionType.Ordinary,
            Date = new DateOnly(2000, 1, 1),
            Amount = 1,
            Currency = account.Currency,
            Title = "Test",
            CreatedAt = DateTimeOffset.UnixEpoch,
            TimeZone = "Etc/UTC",
        });
        await db.SaveChangesAsync(cancellationToken);
        await transaction.RollbackAsync(cancellationToken);
    }

    /// <summary>
    /// Adds a transaction for every date up to and including today that hasn't been handled, and moves on to the next date.
    /// With another Account, each is a transfer with both sides. The caller saves everything together, and holds the lock unless the recurring transaction is new. It needs no
    /// lock on the payees, because the recurring transaction itself keeps its payee from being deleted.
    /// </summary>
    /// <param name="db">Has to be in a database transaction and track the recurring transaction.</param>
    /// <param name="recurring">The recurring transaction, whose time zone decides which day is today.</param>
    /// <param name="now">The current moment.</param>
    /// <param name="cancellationToken">Cancels reading.</param>
    public static async Task CreateDueAsync(
        this KontorfishDbContext db, RecurringTransaction recurring, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var today = TimeZoneInfo.FindSystemTimeZoneById(recurring.TimeZone).DayAt(now);
        var payee = IsDue() ? await db.LoadPayeeAsync(recurring, cancellationToken) : null;
        while (IsDue())
        {
            var created = new Transaction
            {
                AccountId = recurring.AccountId,
                RecurringTransactionId = recurring.Id,
                Type = TransactionType.Ordinary,
                Date = recurring.NextDate,
                Amount = recurring.Amount,
                Currency = recurring.Currency,
                Title = recurring.Title,
                Payee = payee,
                Description = recurring.Description,
                CreatedAt = now.ToUniversalTime(),
                TimeZone = recurring.TimeZone,
            };
            db.Transactions.Add(created);
            if (recurring.OtherAccountId is { } otherAccountId)
            {
                db.AddOtherSide(created, otherAccountId);
            }

            recurring.MoveOn();
        }

        bool IsDue() => recurring.NextDate <= today && !recurring.IsEnded;
    }

    /// <summary>
    /// The payee of a recurring transaction, which <see cref="LockRecurringTransactionAsync"/> doesn't read. Reads it only
    /// the first time.
    /// </summary>
    /// <param name="db">Has to track the recurring transaction.</param>
    /// <param name="recurring">The recurring transaction, which has to be locked unless it is new.</param>
    /// <param name="cancellationToken">Cancels reading.</param>
    public static async Task<Payee?> LoadPayeeAsync(
        this KontorfishDbContext db, RecurringTransaction recurring, CancellationToken cancellationToken)
    {
        await db.Entry(recurring).Reference(r => r.Payee).LoadAsync(cancellationToken);
        return recurring.Payee;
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
        // The version is a system column, which * leaves out.
        var found = await db.RecurringTransactions
            .FromSql($"""SELECT *, xmin FROM "RecurringTransactions" WHERE "Id" = {id} FOR UPDATE""")
            .ToListAsync(cancellationToken);
        return found.SingleOrDefault();
    }

    /// <summary>The transactions that a recurring one has created, not the other sides of those that became transfers.</summary>
    public static IQueryable<Transaction> CreatedBy(this KontorfishDbContext db, Guid id) =>
        db.Transactions.Where(transaction => transaction.RecurringTransactionId == id);

    /// <summary>
    /// Keeps everyone else from changing the transactions that a recurring one has created, and the other sides of those that
    /// became transfers, until the current database transaction ends. Locks them in the order of
    /// <see cref="Transfers.LockSidesAsync"/>, so that neither blocks the other.
    /// </summary>
    /// <param name="db">Has to hold the recurring transaction's lock, so that no other side is added meanwhile.</param>
    /// <param name="id">The recurring transaction's ID.</param>
    /// <param name="cancellationToken">Cancels waiting.</param>
    public static Task LockCreatedAndOtherSidesAsync(
        this KontorfishDbContext db, Guid id, CancellationToken cancellationToken) =>
        db.Database.ExecuteSqlAsync(
            $"""
            SELECT 1 FROM "Transactions"
            WHERE "Id" IN (
                SELECT unnest(ARRAY["Id", "OtherSideId"]) FROM "Transactions" WHERE "RecurringTransactionId" = {id})
            ORDER BY "Id" FOR UPDATE
            """,
            cancellationToken);

    /// <summary>
    /// Waits for whoever holds the lock and keeps everyone from taking it until the current database transaction ends. Call
    /// it before locking a transaction that it created and turning that into a transfer: whoever changes all it has created
    /// then knows every other side before locking them.
    /// </summary>
    public static Task WaitForRecurringTransactionAsync(
        this KontorfishDbContext db, Guid id, CancellationToken cancellationToken) =>
        db.Database.ExecuteSqlAsync(
            $"""SELECT 1 FROM "RecurringTransactions" WHERE "Id" = {id} FOR KEY SHARE""", cancellationToken);
}
