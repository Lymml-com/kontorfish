using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Transactions.EditStartingBalance;

public sealed class EditStartingBalanceHandler(KontorfishDbContext db, TimeProvider time)
{
    public async Task<Results<NoContent, InvalidInput, NotFound>> HandleAsync(
        Guid userId, Guid accountId, EditStartingBalanceRequest request, CancellationToken cancellationToken)
    {
        var found = db.TransactionsOf(userId, TransactionType.Opening).Where(transaction => transaction.AccountId == accountId);

        // Before the input, so that nobody learns from an error that the starting balance exists.
        var before = await found
            .Select(transaction => new { transaction.Currency, transaction.Date })
            .SingleOrDefaultAsync(cancellationToken);
        if (before is null)
        {
            return TypedResults.NotFound();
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

        // Always writes both fields, so that two overlapping edits never mix.
        var saved = await found.ExecuteUpdateAsync(
            update => update
                .SetProperty(transaction => transaction.Amount, details.Amount)
                .SetProperty(transaction => transaction.Date, details.Date),
            cancellationToken);

        // It may have been deleted since it was read.
        return saved == 0 ? TypedResults.NotFound() : TypedResults.NoContent();
    }
}
