using Kontorfish.Api.Common.Database;

namespace Kontorfish.Api.Common.Accounts;

/// <summary>A transaction as an Account's list shows it, with what decides its position.</summary>
public sealed record LoadedTransaction(
    Guid Id,
    TransactionType Type,
    DateOnly Date,
    long Amount,
    string? Title,
    string? Payee,
    OtherAccount? OtherAccount,
    Guid? RecurringTransactionId,
    DateTimeOffset CreatedAt)
{
    public TransactionPosition PositionIn(bool upcoming) =>
        new(upcoming, Date, Type == TransactionType.Opening, CreatedAt, Id);
}

/// <summary>
/// The only place that decides the order of an Account's list of transactions and where a part of it continues. Upcoming
/// transactions come the nearest day first, the others the newest day first. Within a day, the one entered last comes
/// first, and the opening transaction, which holds the balance at the start of its day, is the last. The index
/// <c>IX_Transactions_List</c> (migration <c>TransactionListIndex</c>) follows this order.
/// </summary>
public static class TransactionList
{
    /// <summary>The first part of a section, with one more transaction than fits to show whether there are more.</summary>
    /// <param name="transactions">One Account's transactions.</param>
    /// <param name="db">Where to look up the other Account of a transfer.</param>
    /// <param name="upcoming">Whether to load the upcoming section or the one up to today.</param>
    /// <param name="today">The day it is for the User.</param>
    public static IQueryable<LoadedTransaction> FirstPart(
        this IQueryable<Transaction> transactions, KontorfishDbContext db, bool upcoming, DateOnly today) =>
        // The same comparison as in Balances.IsUpcoming, which can't be translated to SQL.
        (upcoming ? transactions.Where(transaction => transaction.Date > today) : transactions.Where(transaction => transaction.Date <= today))
            .Part(db, upcoming);

    /// <summary>
    /// The part of the section that continues right after the position, with one more transaction than fits. It doesn't
    /// ask which day is today: the section keeps the transactions it had when its first part was loaded.
    /// </summary>
    public static IQueryable<LoadedTransaction> PartAfter(
        this IQueryable<Transaction> transactions, KontorfishDbContext db, TransactionPosition position)
    {
        var (date, opening, createdAt, id) = (position.Date, position.Opening, position.CreatedAt, position.Id);
        // On the position's day, nothing follows the opening transaction, and it follows every other. The range on the
        // day alone lets PostgreSQL start reading the index at the position.
        return (position.Upcoming
                ? transactions.Where(transaction => transaction.Date >= date
                    && (transaction.Date > date || (!opening
                        && (transaction.Type == TransactionType.Opening
                            || transaction.CreatedAt < createdAt
                            || (transaction.CreatedAt == createdAt && transaction.Id.CompareTo(id) < 0)))))
                : transactions.Where(transaction => transaction.Date <= date
                    && (transaction.Date < date || (!opening
                        && (transaction.Type == TransactionType.Opening
                            || transaction.CreatedAt < createdAt
                            || (transaction.CreatedAt == createdAt && transaction.Id.CompareTo(id) < 0))))))
            .Part(db, position.Upcoming);
    }

    private static IQueryable<LoadedTransaction> Part(
        this IQueryable<Transaction> transactions, KontorfishDbContext db, bool upcoming) =>
        (upcoming ? transactions.OrderBy(transaction => transaction.Date) : transactions.OrderByDescending(transaction => transaction.Date))
            .ThenBy(transaction => transaction.Type == TransactionType.Opening)
            .ThenByDescending(transaction => transaction.CreatedAt)
            .ThenByDescending(transaction => transaction.Id)
            .Take(TransactionPosition.PartSize + 1)
            .LeftJoin(db.Transactions, side => side.OtherSideId, other => other.Id, (transaction, other) => new { transaction, other })
            .LeftJoin(db.Accounts, sides => sides.other!.AccountId, account => account.Id, (sides, account) => new { sides.transaction, account })
            .Select(found => new LoadedTransaction(
                found.transaction.Id,
                found.transaction.Type,
                found.transaction.Date,
                found.transaction.Amount,
                found.transaction.Title,
                found.transaction.Payee,
                found.account == null ? null : new OtherAccount(found.account.Id, found.account.Name),
                found.transaction.RecurringTransactionId,
                found.transaction.CreatedAt));
}
