using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Transactions.DeleteTransaction;

public sealed class DeleteTransactionHandler(KontorfishDbContext db)
{
    /// <param name="version">The version that the User saw. A transaction that has changed since is kept.</param>
    public async Task<Results<NoContent, NotFound, Conflict>> HandleAsync(
        Guid userId, Guid transactionId, uint version, CancellationToken cancellationToken)
    {
        if (!await db.TransactionsOf(userId, TransactionType.Ordinary)
            .AnyAsync(transaction => transaction.Id == transactionId, cancellationToken))
        {
            return TypedResults.NotFound();
        }

        // Waits for an overlapping change, after which the version no longer matches. Access has been checked above; another
        // condition on the Account wouldn't match either if that change moved it.
        var deleted = await db.Transactions
            .Where(transaction => transaction.Id == transactionId && transaction.Version == version)
            .ExecuteDeleteAsync(cancellationToken);
        if (deleted > 0)
        {
            return TypedResults.NoContent();
        }

        return await db.Transactions.AnyAsync(transaction => transaction.Id == transactionId, cancellationToken)
            ? TypedResults.Conflict()
            : TypedResults.NotFound();
    }
}
