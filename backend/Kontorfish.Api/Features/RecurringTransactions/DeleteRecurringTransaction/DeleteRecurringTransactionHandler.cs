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
        // another condition on the Account wouldn't match either if that change moved it. The database removes the link from
        // the transactions it has created.
        var deleted = await db.RecurringTransactions
            .Where(recurring => recurring.Id == recurringTransactionId && recurring.Version == version)
            .ExecuteDeleteAsync(cancellationToken);
        if (deleted > 0)
        {
            return TypedResults.NoContent();
        }

        return await db.RecurringTransactions.AnyAsync(recurring => recurring.Id == recurringTransactionId, cancellationToken)
            ? TypedResults.Conflict()
            : TypedResults.NotFound();
    }
}
