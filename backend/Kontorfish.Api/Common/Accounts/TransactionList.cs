using Kontorfish.Api.Common.Database;

namespace Kontorfish.Api.Common.Accounts;

/// <summary>A transaction as an Account's list shows it, with what decides its position.</summary>
public sealed record LoadedTransaction(
    Guid Id,
    TransactionType Type,
    DateOnly Date,
    long Amount,
    string? Title,
    NamedPayee? Payee,
    OtherAccount? OtherAccount,
    Guid? RecurringTransactionId,
    DateTimeOffset CreatedAt)
{
    public TransactionPosition PositionIn(bool upcoming) =>
        new(upcoming, Date, Type == TransactionType.Opening, CreatedAt, Id);
}

/// <summary>A transaction as a payee's list shows it, with what decides its position.</summary>
public sealed record LoadedPayeeTransaction(
    Guid Id,
    DateOnly Date,
    long Amount,
    string? Title,
    AccountOfTransaction Account,
    Guid? RecurringTransactionId,
    DateTimeOffset CreatedAt)
{
    /// <summary>No payee's list has an opening transaction, not even the one of the unknown payee.</summary>
    public TransactionPosition PositionIn(bool upcoming) => new(upcoming, Date, Opening: false, CreatedAt, Id);
}

/// <summary>The Account that a transaction in a list across Accounts belongs to.</summary>
/// <param name="Id">The Account's ID.</param>
/// <param name="Name">The Account's name.</param>
/// <param name="Currency">ISO 4217 code of the currency of the transaction's amount.</param>
public sealed record AccountOfTransaction(Guid Id, string Name, string Currency);

/// <summary>
/// The only place that decides the order of a list of transactions, an Account's or a payee's, and where a part of it
/// continues. Upcoming transactions come the nearest day first, the others the newest day first. Within a day, the one
/// entered last comes first, and the opening transaction, which holds the balance at the start of its day, is the last. The
/// index <c>IX_Transactions_List</c> (migration <c>TransactionListIndex</c>) follows this order for an Account.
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
        transactions.InFirstPart(upcoming, today).Load(db);

    /// <summary>The same as <see cref="FirstPart"/>, for the transactions of one payee.</summary>
    public static IQueryable<LoadedPayeeTransaction> FirstPartOfPayee(
        this IQueryable<Transaction> transactions, KontorfishDbContext db, bool upcoming, DateOnly today) =>
        transactions.InFirstPart(upcoming, today).LoadWithAccounts(db);

    /// <summary>
    /// The part of the section that continues right after the position, with one more transaction than fits. It doesn't
    /// ask which day is today: the section keeps the transactions it had when its first part was loaded.
    /// </summary>
    public static IQueryable<LoadedTransaction> PartAfter(
        this IQueryable<Transaction> transactions, KontorfishDbContext db, TransactionPosition position) =>
        transactions.InPartAfter(position).Load(db);

    /// <summary>The same as <see cref="PartAfter"/>, for the transactions of one payee.</summary>
    public static IQueryable<LoadedPayeeTransaction> PartOfPayeeAfter(
        this IQueryable<Transaction> transactions, KontorfishDbContext db, TransactionPosition position) =>
        transactions.InPartAfter(position).LoadWithAccounts(db);

    private static IQueryable<Transaction> InFirstPart(this IQueryable<Transaction> transactions, bool upcoming, DateOnly today) =>
        // The same comparison as in Balances.IsUpcoming, which can't be translated to SQL.
        (upcoming ? transactions.Where(transaction => transaction.Date > today) : transactions.Where(transaction => transaction.Date <= today))
            .InPart(upcoming);

    private static IQueryable<Transaction> InPartAfter(this IQueryable<Transaction> transactions, TransactionPosition position)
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
            .InPart(position.Upcoming);
    }

    private static IQueryable<Transaction> InPart(this IQueryable<Transaction> transactions, bool upcoming) =>
        (upcoming ? transactions.OrderBy(transaction => transaction.Date) : transactions.OrderByDescending(transaction => transaction.Date))
            .ThenBy(transaction => transaction.Type == TransactionType.Opening)
            .ThenByDescending(transaction => transaction.CreatedAt)
            .ThenByDescending(transaction => transaction.Id)
            .Take(TransactionPosition.PartSize + 1);

    private static IQueryable<LoadedTransaction> Load(this IQueryable<Transaction> transactions, KontorfishDbContext db) =>
        transactions
            .WithOtherSides(db)
            .Select(sides => new LoadedTransaction(
                sides.Transaction.Id,
                sides.Transaction.Type,
                sides.Transaction.Date,
                sides.Transaction.Amount,
                sides.Transaction.Title,
                sides.Transaction.Payee == null ? null : new NamedPayee(sides.Transaction.Payee.Id, sides.Transaction.Payee.Name),
                sides.OtherAccount == null ? null : new OtherAccount(sides.OtherAccount.Id, sides.OtherAccount.Name),
                sides.RecurringTransactionId,
                sides.Transaction.CreatedAt));

    /// <summary>A payee's transactions are never one side of a transfer, so only their own Accounts are looked up.</summary>
    private static IQueryable<LoadedPayeeTransaction> LoadWithAccounts(
        this IQueryable<Transaction> transactions, KontorfishDbContext db) =>
        transactions.Join(
            db.Accounts,
            transaction => transaction.AccountId,
            account => account.Id,
            (transaction, account) => new LoadedPayeeTransaction(
                transaction.Id,
                transaction.Date,
                transaction.Amount,
                transaction.Title,
                new AccountOfTransaction(account.Id, account.Name, account.Currency),
                transaction.RecurringTransactionId,
                transaction.CreatedAt));
}
