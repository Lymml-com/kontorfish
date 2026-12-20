using System.Diagnostics.CodeAnalysis;
using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Transactions.GetTransaction;

[ExcludeFromCodeCoverage(Justification = "Only a query, which the integration tests run on PostgreSQL.")]
public sealed class GetTransactionHandler(KontorfishDbContext db)
{
    /// <summary>Returns <c>null</c> if there is no such expense or income, or the User can't reach its Workspace.</summary>
    public Task<GetTransactionResponse?> HandleAsync(Guid userId, Guid transactionId, CancellationToken cancellationToken) =>
        db.TransactionsOf(userId, TransactionType.Ordinary)
            .Where(transaction => transaction.Id == transactionId)
            .Join(
                db.Accounts,
                transaction => transaction.AccountId,
                account => account.Id,
                (transaction, account) => new GetTransactionResponse(
                    transaction.Id,
                    new GetTransactionAccount(account.Id, account.Name, account.Currency),
                    transaction.Amount,
                    transaction.Date,
                    // Only an opening transaction has none.
                    transaction.Title!,
                    transaction.Payee,
                    transaction.Description))
            .SingleOrDefaultAsync(cancellationToken);
}
