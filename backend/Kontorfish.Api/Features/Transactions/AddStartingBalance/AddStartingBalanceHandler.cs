using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Kontorfish.Api.Features.Transactions.AddStartingBalance;

public sealed class AddStartingBalanceHandler(KontorfishDbContext db, TimeProvider time)
{
    public async Task<Results<Created, InvalidInput, NotFound>> HandleAsync(
        Guid userId, Guid accountId, AddStartingBalanceRequest request, CancellationToken cancellationToken)
    {
        // Before the input, so that nobody learns from an error that the Account exists.
        var account = await db.AccountsOf(userId).SingleOrDefaultAsync(account => account.Id == accountId, cancellationToken);
        if (account is null)
        {
            return TypedResults.NotFound();
        }

        var now = time.GetUtcNow().ToUniversalTime();
        if (!request.TryRead(account.Currency, now, out var details, out var errors))
        {
            return new InvalidInput(errors);
        }

        if (!request.AcceptBeforeStart
            && BeforeStart.CheckStart(
                previous: null,
                details.Date,
                await db.LatestBeforeAsync(userId, accountId, details.Date, cancellationToken)) is { } warning)
        {
            return new InvalidInput(warning);
        }

        account.Transactions.Add(new Transaction
        {
            Type = TransactionType.Opening,
            Date = details.Date,
            Amount = details.Amount,
            Currency = account.Currency,
            CreatedAt = now,
            TimeZone = request.TimeZone,
        });
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        // Only the database can tell, because another request may be adding one at the same time.
        catch (DbUpdateException exception) when (exception.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation,
            ConstraintName: KontorfishDbContext.OneOpeningTransactionIndex,
        })
        {
            return new InvalidInput(new InputError("#", "startingBalance.exists", "The Account already has a starting balance."));
        }

        return TypedResults.Created();
    }
}
