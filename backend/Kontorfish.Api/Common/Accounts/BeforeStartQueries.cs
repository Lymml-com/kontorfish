using Kontorfish.Api.Common.Database;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Common.Accounts;

/// <summary>What <see cref="BeforeStart"/> needs to know about an Account the User can reach.</summary>
public static class BeforeStartQueries
{
    /// <returns>The day of the Account's opening transaction, or <c>null</c> if it has none.</returns>
    public static Task<DateOnly?> StartOfAsync(
        this KontorfishDbContext db, Guid userId, Guid accountId, CancellationToken cancellationToken) =>
        db.TransactionsOf(userId, TransactionType.Opening)
            .Where(transaction => transaction.AccountId == accountId)
            .Select(transaction => (DateOnly?)transaction.Date)
            .SingleOrDefaultAsync(cancellationToken);

    /// <returns>The latest day of an expense or income of the Account before <paramref name="day"/>, if any.</returns>
    public static Task<DateOnly?> LatestBeforeAsync(
        this KontorfishDbContext db, Guid userId, Guid accountId, DateOnly day, CancellationToken cancellationToken) =>
        db.TransactionsOf(userId, TransactionType.Ordinary)
            .Where(transaction => transaction.AccountId == accountId && transaction.Date < day)
            .MaxAsync(transaction => (DateOnly?)transaction.Date, cancellationToken);
}
