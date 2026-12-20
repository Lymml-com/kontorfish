using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Transactions.ListTransactions;

public sealed class ListTransactionsHandler(KontorfishDbContext db)
{
    /// <summary>Returns <c>null</c> if the Account doesn't exist or the User can't reach its Workspace.</summary>
    public Task<ListTransactionsResponse?> HandleAsync(Guid userId, Guid accountId, CancellationToken cancellationToken) =>
        // One SQL statement, so that the balance always matches the transactions.
        db.AccountsOf(userId)
            .Where(account => account.Id == accountId)
            .WithBalances()
            .Select(found => new ListTransactionsResponse(
                new TransactionsAccount(
                    found.Account.Id,
                    found.Account.Name,
                    found.Account.Currency,
                    found.Balance,
                    found.Account.Transactions.Any(transaction => transaction.Type == TransactionType.Opening)),
                found.Account.Transactions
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
                    .ToList()))
            .SingleOrDefaultAsync(cancellationToken);
}
