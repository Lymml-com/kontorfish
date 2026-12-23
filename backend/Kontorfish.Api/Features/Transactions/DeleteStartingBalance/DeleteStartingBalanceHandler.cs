using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Transactions.DeleteStartingBalance;

public sealed class DeleteStartingBalanceHandler(KontorfishDbContext db)
{
    public async Task<Results<NoContent, NotFound>> HandleAsync(Guid userId, Guid accountId, CancellationToken cancellationToken)
    {
        var deleted = await db.TransactionsOf(userId, TransactionType.Opening)
            .Where(transaction => transaction.AccountId == accountId)
            .ExecuteDeleteAsync(cancellationToken);
        return deleted == 0 ? TypedResults.NotFound() : TypedResults.NoContent();
    }
}
