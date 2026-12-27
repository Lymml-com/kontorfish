using Kontorfish.Api.Common.Database;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Common.Accounts;

/// <summary>The Account that the money of a transfer goes to or comes from, seen from one of its sides.</summary>
/// <param name="Id">The Account's ID.</param>
/// <param name="Name">The Account's name.</param>
public sealed record OtherAccount(Guid Id, string Name);

/// <summary>A transaction and, if it is one side of a transfer, the other side.</summary>
public sealed record TransactionSides(Transaction Transaction, Transaction? Other)
{
    /// <summary>
    /// Whether neither has changed since these versions were read. The first change wins for a transfer as a whole (ADR
    /// 0017), so a missing or superfluous <paramref name="otherVersion"/> is as outdated as a wrong one.
    /// </summary>
    public bool AreAsRead(uint version, uint? otherVersion) =>
        Transaction.Version == version && Other?.Version == otherVersion;
}

/// <summary>
/// A transfer is two linked transactions, its sides, in two Accounts of one Workspace and with opposite amounts (ADR 0017).
/// </summary>
public static class Transfers
{
    /// <summary>
    /// Makes a new transaction one side of a transfer by adding the other side, which starts with the same date and texts.
    /// The caller saves both together.
    /// </summary>
    /// <param name="db">Has to track the transaction.</param>
    /// <param name="transaction">The side that exists already, without a payee.</param>
    /// <param name="otherAccountId">Where to add the other side. It has to follow the rules in <see cref="OtherAccountInput"/>.</param>
    public static void AddOtherSide(this KontorfishDbContext db, Transaction transaction, Guid otherAccountId)
    {
        var other = new Transaction
        {
            AccountId = otherAccountId,
            Type = TransactionType.Ordinary,
            Date = transaction.Date,
            Amount = -transaction.Amount,
            Currency = transaction.Currency,
            Title = transaction.Title,
            Description = transaction.Description,
            CreatedAt = transaction.CreatedAt,
            TimeZone = transaction.TimeZone,
        };
        // Gives it its ID.
        db.Transactions.Add(other);
        transaction.OtherSideId = other.Id;
        other.OtherSideId = transaction.Id;
    }

    /// <summary>The other sides of those that are part of a transfer, whose User has to have access to them already.</summary>
    public static IQueryable<Transaction> OtherSidesOf(this KontorfishDbContext db, IQueryable<Transaction> transactions) =>
        db.Transactions.Where(other => transactions.Any(transaction => transaction.OtherSideId == other.Id));

    /// <summary>
    /// Reads a transaction with its other side, or <c>null</c> if it doesn't exist, and keeps everyone else from changing
    /// either until the current database transaction ends. Always locks them in the same order, so that requests from
    /// opposite sides wait for each other instead of blocking each other.
    /// </summary>
    /// <remarks>
    /// Begin a database transaction and check the User's access first. <paramref name="db"/> must not track either of them
    /// yet, because EF Core would keep the old values.
    /// </remarks>
    public static async Task<TransactionSides?> LockSidesAsync(
        this KontorfishDbContext db, Guid id, CancellationToken cancellationToken)
    {
        // If the link changes before the lock is held, so does the version, which makes the request outdated anyway.
        Guid[] ids = await db.Transactions
            .Where(transaction => transaction.Id == id && transaction.OtherSideId != null)
            .Select(transaction => transaction.OtherSideId!.Value)
            .ToArrayAsync(cancellationToken) is [var otherId] ? [id, otherId] : [id];
        // The version is a system column, which * leaves out.
        var locked = await db.Transactions
            .FromSql($"""SELECT *, xmin FROM "Transactions" WHERE "Id" = ANY ({ids}) ORDER BY "Id" FOR UPDATE""")
            .ToListAsync(cancellationToken);
        return locked.SingleOrDefault(transaction => transaction.Id == id) is { } found
            ? new TransactionSides(found, locked.SingleOrDefault(transaction => transaction.Id != id))
            : null;
    }
}
