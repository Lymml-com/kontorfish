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
        // One SQL statement, so that the balances always match the transactions.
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
                Transactions = found.Account.Transactions
                    .OrderByDescending(transaction => transaction.Date)
                    // It holds the balance at the start of its day.
                    .ThenBy(transaction => transaction.Type == TransactionType.Opening)
                    .ThenByDescending(transaction => transaction.CreatedAt)
                    .ThenByDescending(transaction => transaction.Id)
                    .Select(transaction => new ListedTransaction(
                        transaction.Id,
                        transaction.Type,
                        transaction.Date,
                        transaction.Amount,
                        transaction.Title,
                        transaction.Payee))
                    .ToList(),
            })
            .SingleOrDefaultAsync(cancellationToken);
        if (found is null)
        {
            return null;
        }

        var sections = found.Transactions.ToLookup(transaction => Balances.IsUpcoming(transaction.Date, today));
        return new ListTransactionsResponse(
            // Sorting is stable, so the order within a day stays.
            found.Account, [.. sections[true].OrderBy(transaction => transaction.Date)], [.. sections[false]]);
    }
}
