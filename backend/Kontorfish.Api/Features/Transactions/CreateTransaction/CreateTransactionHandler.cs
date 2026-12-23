using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Transactions.CreateTransaction;

public sealed class CreateTransactionHandler(KontorfishDbContext db, TimeProvider time)
{
    public async Task<Results<Created<CreateTransactionResponse>, InvalidInput, NotFound>> HandleAsync(
        Guid userId, Guid accountId, CreateTransactionRequest request, CancellationToken cancellationToken)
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
            && BeforeStart.CheckTransaction(
                await db.StartOfAsync(userId, accountId, cancellationToken), details.Date, changed: true) is { } warning)
        {
            return new InvalidInput(warning);
        }

        var transaction = new Transaction
        {
            Type = TransactionType.Ordinary,
            Date = details.Date,
            Amount = details.Amount,
            Currency = account.Currency,
            Title = details.Title,
            Payee = details.Payee,
            Description = details.Description,
            CreatedAt = now,
            TimeZone = request.TimeZone,
        };
        account.Transactions.Add(transaction);
        await db.SaveChangesAsync(cancellationToken);
        return TypedResults.Created((string?)null, new CreateTransactionResponse(transaction.Id));
    }
}
