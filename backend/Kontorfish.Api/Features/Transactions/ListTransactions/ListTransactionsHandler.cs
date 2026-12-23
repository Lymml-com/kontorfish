using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.TimeZones;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Transactions.ListTransactions;

public sealed class ListTransactionsHandler(KontorfishDbContext db, TimeProvider time)
{
    /// <summary>Returns <c>null</c> if the Account doesn't exist or the User can't reach its Workspace.</summary>
    public async Task<ListTransactionsResponse?> HandleAsync(
        Guid userId, Guid accountId, string? timeZone, CancellationToken cancellationToken)
    {
        var today = TimeZoneName.FindOrUtc(timeZone).DayAt(time.GetUtcNow());
        // One SQL statement, so that the balances always match the transactions. One more than a part shows whether there
        // are more. The order must be the same as in ListMoreTransactions.
        var found = await db.AccountsOf(userId)
            .Where(account => account.Id == accountId)
            .WithBalances(today)
            .Select(found => new
            {
                Account = new TransactionsAccount(
                    found.Account.Id,
                    found.Account.Name,
                    found.Account.Currency,
                    found.Balance,
                    found.ProjectedBalance,
                    found.Account.Transactions.Any(transaction => transaction.Type == TransactionType.Opening)),
                Upcoming = found.Account.Transactions
                    // The same comparison as in Balances.IsUpcoming, which can't be translated to SQL.
                    .Where(transaction => transaction.Date > today)
                    .OrderBy(transaction => transaction.Date)
                    .ThenBy(transaction => transaction.Type == TransactionType.Opening)
                    .ThenByDescending(transaction => transaction.CreatedAt)
                    .ThenByDescending(transaction => transaction.Id)
                    .Take(TransactionPosition.PartSize + 1)
                    .Select(transaction => new LoadedTransaction(
                        transaction.Id,
                        transaction.Type,
                        transaction.Date,
                        transaction.Amount,
                        transaction.Title,
                        transaction.Payee,
                        transaction.CreatedAt))
                    .ToList(),
                Transactions = found.Account.Transactions
                    .Where(transaction => transaction.Date <= today)
                    .OrderByDescending(transaction => transaction.Date)
                    // It holds the balance at the start of its day.
                    .ThenBy(transaction => transaction.Type == TransactionType.Opening)
                    .ThenByDescending(transaction => transaction.CreatedAt)
                    .ThenByDescending(transaction => transaction.Id)
                    .Take(TransactionPosition.PartSize + 1)
                    .Select(transaction => new LoadedTransaction(
                        transaction.Id,
                        transaction.Type,
                        transaction.Date,
                        transaction.Amount,
                        transaction.Title,
                        transaction.Payee,
                        transaction.CreatedAt))
                    .ToList(),
            })
            .SingleOrDefaultAsync(cancellationToken);
        if (found is null)
        {
            return null;
        }

        var (upcoming, moreUpcoming) = TransactionPosition.Split(found.Upcoming, loaded => loaded.PositionIn(upcoming: true));
        var (transactions, moreTransactions) =
            TransactionPosition.Split(found.Transactions, loaded => loaded.PositionIn(upcoming: false));
        return new ListTransactionsResponse(
            found.Account,
            [.. upcoming.Select(loaded => loaded.Listed)],
            moreUpcoming,
            [.. transactions.Select(loaded => loaded.Listed)],
            moreTransactions);
    }

    /// <summary>A listed transaction with what decides its position.</summary>
    private sealed record LoadedTransaction(
        Guid Id, TransactionType Type, DateOnly Date, long Amount, string? Title, string? Payee, DateTimeOffset CreatedAt)
    {
        public ListedTransaction Listed => new(Id, Type, Date, Amount, Title, Payee);

        public TransactionPosition PositionIn(bool upcoming) =>
            new(upcoming, Date, Type == TransactionType.Opening, CreatedAt, Id);
    }
}
