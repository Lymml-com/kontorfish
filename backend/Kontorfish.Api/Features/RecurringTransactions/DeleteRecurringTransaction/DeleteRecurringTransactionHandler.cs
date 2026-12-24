using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.RecurringTransactions;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.RecurringTransactions.DeleteRecurringTransaction;

public sealed class DeleteRecurringTransactionHandler(KontorfishDbContext db)
{
    public async Task<Results<NoContent, NotFound>> HandleAsync(
        Guid userId, Guid recurringTransactionId, CancellationToken cancellationToken)
    {
        if (!await db.RecurringTransactionsOf(userId)
            .AnyAsync(recurring => recurring.Id == recurringTransactionId, cancellationToken))
        {
            return TypedResults.NotFound();
        }

        // Waits for whoever holds its lock. Only by ID: a condition on the Account would no longer match if an edit moves it
        // to another one meanwhile. The database removes the link from the transactions it has created.
        var deleted = await db.RecurringTransactions
            .Where(recurring => recurring.Id == recurringTransactionId)
            .ExecuteDeleteAsync(cancellationToken);
        return deleted == 0 ? TypedResults.NotFound() : TypedResults.NoContent();
    }
}
