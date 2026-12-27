using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Transactions.EditStartingBalance;

public sealed class EditStartingBalanceHandler(KontorfishDbContext db, TimeProvider time)
{
    public async Task<Results<NoContent, InvalidInput, NotFound, Conflict>> HandleAsync(
        Guid userId, Guid accountId, EditStartingBalanceRequest request, CancellationToken cancellationToken)
    {
        var found = db.TransactionsOf(userId, TransactionType.Opening).Where(transaction => transaction.AccountId == accountId);

        // Before the input, so that nobody learns from an error that the starting balance exists.
        var before = await found
            .Select(transaction => new { transaction.Currency, transaction.Date, transaction.Version })
            .SingleOrDefaultAsync(cancellationToken);
        if (before is null)
        {
            return TypedResults.NotFound();
        }

        if (before.Version != request.Version)
        {
            return TypedResults.Conflict();
        }

        if (!request.TryRead(before.Currency, time.GetUtcNow(), out var details, out var errors))
        {
            return new InvalidInput(errors);
        }

        if (!request.AcceptBeforeStart
            && BeforeStart.CheckStart(
                before.Date,
                details.Date,
                await db.LatestBeforeAsync(userId, accountId, details.Date, cancellationToken)) is { } warning)
        {
            return new InvalidInput(warning);
        }

        // Waits for an overlapping change, after which the version no longer matches.
        var updated = await found
            .Where(transaction => transaction.Version == request.Version)
            .ExecuteUpdateAsync(
                update => update
                    .SetProperty(transaction => transaction.Amount, details.Amount)
                    .SetProperty(transaction => transaction.Date, details.Date),
                cancellationToken);
        if (updated > 0)
        {
            return TypedResults.NoContent();
        }

        return await found.AnyAsync(cancellationToken) ? TypedResults.Conflict() : TypedResults.NotFound();
    }
}
