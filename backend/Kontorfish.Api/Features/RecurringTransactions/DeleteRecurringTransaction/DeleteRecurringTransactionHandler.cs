using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.RecurringTransactions;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.RecurringTransactions.DeleteRecurringTransaction;

public sealed class DeleteRecurringTransactionHandler(KontorfishDbContext db)
{
    /// <param name="version">The version that the User saw. A recurring transaction that has changed since is kept.</param>
    public async Task<Results<NoContent, NotFound, Conflict>> HandleAsync(
        Guid userId, Guid recurringTransactionId, uint version, CancellationToken cancellationToken)
    {
        if (!await db.RecurringTransactionsOf(userId)
            .AnyAsync(recurring => recurring.Id == recurringTransactionId, cancellationToken))
        {
            return TypedResults.NotFound();
        }

        // Waits for whoever holds its lock. If they change it, the version no longer matches. Access has been checked above;
        // checking it again could fail if that change moved it to another Account.
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        if (await db.LockRecurringTransactionAsync(recurringTransactionId, cancellationToken) is not { } recurring)
        {
            // It has been deleted since.
            return TypedResults.NotFound();
        }

        if (recurring.Version != version)
        {
            return TypedResults.Conflict();
        }

        // The database removes the link from the transactions it has created, in any order. So lock them in the usual one before,
        // and the payees afterwards.
        await db.LockCreatedAndOtherSidesAsync(recurringTransactionId, cancellationToken);
        await db.RecurringTransactions
            .Where(deleted => deleted.Id == recurringTransactionId)
            .ExecuteDeleteAsync(cancellationToken);
        if (recurring is { PayeeId: { } payeeId, PayeeWorkspaceId: { } payeeWorkspaceId })
        {
            await db.LockPayeesAsync([payeeWorkspaceId], cancellationToken);
            await db.DeleteUnusedPayeesAsync([payeeId], cancellationToken);
        }

        await transaction.CommitAsync(cancellationToken);
        return TypedResults.NoContent();
    }
}
