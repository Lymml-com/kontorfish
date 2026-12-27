using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Transactions.DeleteTransaction;

public sealed class DeleteTransactionHandler(KontorfishDbContext db)
{
    /// <summary>Deletes both sides if it is part of a transfer.</summary>
    /// <param name="userId">The signed-in User.</param>
    /// <param name="transactionId">The transaction, which can be either side of a transfer.</param>
    /// <param name="version">The version that the User saw. A transaction that has changed since is kept.</param>
    /// <param name="otherVersion">The version of the other side, or <c>null</c> if the User saw no transfer.</param>
    /// <param name="cancellationToken">Cancels waiting and deleting.</param>
    public async Task<Results<NoContent, NotFound, Conflict>> HandleAsync(
        Guid userId, Guid transactionId, uint version, uint? otherVersion, CancellationToken cancellationToken)
    {
        if (!await db.TransactionsOf(userId, TransactionType.Ordinary)
            .AnyAsync(transaction => transaction.Id == transactionId, cancellationToken))
        {
            return TypedResults.NotFound();
        }

        // Waits for an overlapping change, after which the versions no longer match.
        await using var dbTransaction = await db.Database.BeginTransactionAsync(cancellationToken);
        if (await db.LockSidesAsync(transactionId, cancellationToken) is not { } sides)
        {
            // It has been deleted since.
            return TypedResults.NotFound();
        }

        if (!sides.AreAsRead(version, otherVersion))
        {
            return TypedResults.Conflict();
        }

        if (sides.Transaction.PayeeWorkspaceId is { } payeeWorkspaceId)
        {
            await db.LockPayeesAsync([payeeWorkspaceId], cancellationToken);
        }

        await db.Transactions
            .Where(transaction => transaction.Id == transactionId || transaction.Id == sides.Transaction.OtherSideId)
            .ExecuteDeleteAsync(cancellationToken);
        if (sides.Transaction.PayeeId is { } payeeId)
        {
            await db.DeleteUnusedPayeesAsync([payeeId], cancellationToken);
        }

        await dbTransaction.CommitAsync(cancellationToken);
        return TypedResults.NoContent();
    }
}
