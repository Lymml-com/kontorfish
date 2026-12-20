using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Transactions.DeleteTransaction;

public sealed class DeleteTransactionHandler(KontorfishDbContext db)
{
    public async Task<Results<NoContent, NotFound>> HandleAsync(Guid userId, Guid transactionId, CancellationToken cancellationToken)
    {
        var deleted = await db.TransactionsOf(userId, TransactionType.Ordinary)
            .Where(transaction => transaction.Id == transactionId)
            .ExecuteDeleteAsync(cancellationToken);
        return deleted == 0 ? TypedResults.NotFound() : TypedResults.NoContent();
    }
}
