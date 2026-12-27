using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Transactions.DeleteStartingBalance;

public sealed class DeleteStartingBalanceHandler(KontorfishDbContext db)
{
    /// <param name="version">The version that the User saw. A starting balance that has changed since is kept.</param>
    public async Task<Results<NoContent, NotFound, Conflict>> HandleAsync(
        Guid userId, Guid accountId, uint version, CancellationToken cancellationToken)
    {
        var found = db.TransactionsOf(userId, TransactionType.Opening).Where(transaction => transaction.AccountId == accountId);

        // Waits for an overlapping change, after which the version no longer matches.
        var deleted = await found.Where(transaction => transaction.Version == version).ExecuteDeleteAsync(cancellationToken);
        if (deleted > 0)
        {
            return TypedResults.NoContent();
        }

        return await found.AnyAsync(cancellationToken) ? TypedResults.Conflict() : TypedResults.NotFound();
    }
}
