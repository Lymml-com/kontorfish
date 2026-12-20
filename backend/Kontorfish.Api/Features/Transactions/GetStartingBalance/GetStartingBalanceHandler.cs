using System.Diagnostics.CodeAnalysis;
using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Transactions.GetStartingBalance;

[ExcludeFromCodeCoverage(Justification = "Only a query, which the integration tests run on PostgreSQL.")]
public sealed class GetStartingBalanceHandler(KontorfishDbContext db)
{
    /// <summary>Returns <c>null</c> if the Account has no starting balance or the User can't reach its Workspace.</summary>
    public Task<GetStartingBalanceResponse?> HandleAsync(Guid userId, Guid accountId, CancellationToken cancellationToken) =>
        db.TransactionsOf(userId, TransactionType.Opening)
            .Where(transaction => transaction.AccountId == accountId)
            .Join(
                db.Accounts,
                transaction => transaction.AccountId,
                account => account.Id,
                (transaction, account) => new GetStartingBalanceResponse(
                    new GetStartingBalanceAccount(account.Id, account.Name, account.Currency),
                    transaction.Amount,
                    transaction.Date))
            .SingleOrDefaultAsync(cancellationToken);
}
