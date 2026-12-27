using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Transactions.EditTransaction;

public sealed class EditTransactionHandler(KontorfishDbContext db, TimeProvider time)
{
    public async Task<Results<NoContent, InvalidInput, NotFound, Conflict>> HandleAsync(
        Guid userId, Guid transactionId, EditTransactionRequest request, CancellationToken cancellationToken)
    {
        // Before the input, so that nobody learns from an error that the transaction exists.
        var before = await db.TransactionsOf(userId, TransactionType.Ordinary)
            .Where(transaction => transaction.Id == transactionId)
            .Join(
                db.Accounts,
                transaction => transaction.AccountId,
                account => account.Id,
                (transaction, account) => new
                {
                    Scope = new AccountScope(account.WorkspaceId, account.Currency),
                    transaction.AccountId,
                    transaction.Date,
                    transaction.Version,
                    IsTransfer = transaction.OtherSideId != null,
                })
            .SingleOrDefaultAsync(cancellationToken);
        if (before is null)
        {
            return TypedResults.NotFound();
        }

        if (before.Version != request.Version)
        {
            return TypedResults.Conflict();
        }

        if (before.IsTransfer)
        {
            // Otherwise, the two sides would no longer match.
            return new InvalidInput(new InputError(
                "#", "transfer.notEditable", "A transfer can't be edited. Delete it and record it again."));
        }

        var from = before.Scope;

        var to = await db.AccountsOf(userId)
            .Where(account => account.Id == request.AccountId)
            .Select(account => new AccountScope(account.WorkspaceId, account.Currency))
            .SingleOrDefaultAsync(cancellationToken);
        var accountError = AccountChange.Check(from, to);
        if (!request.TryRead(from.Currency, time.GetUtcNow(), out var details, out var errors) || accountError is not null)
        {
            return new InvalidInput(accountError is null ? errors : [accountError, .. errors]);
        }

        var changed = details.Date != before.Date || request.AccountId != before.AccountId;
        if (!request.AcceptBeforeStart
            && BeforeStart.CheckTransaction(
                await db.StartOfAsync(userId, request.AccountId, cancellationToken), details.Date, changed) is { } warning)
        {
            return new InvalidInput(warning);
        }

        // Waits for an overlapping change, after which the version no longer matches. Access has been checked above; another
        // condition on the Account wouldn't match either if that change moved it.
        var updated = await db.Transactions
            .Where(transaction => transaction.Id == transactionId && transaction.Version == request.Version)
            .ExecuteUpdateAsync(
                update => update
                    .SetProperty(transaction => transaction.AccountId, request.AccountId)
                    .SetProperty(transaction => transaction.Amount, details.Amount)
                    .SetProperty(transaction => transaction.Date, details.Date)
                    .SetProperty(transaction => transaction.Title, details.Title)
                    .SetProperty(transaction => transaction.Payee, details.Payee)
                    .SetProperty(transaction => transaction.Description, details.Description),
                cancellationToken);

        if (updated > 0)
        {
            return TypedResults.NoContent();
        }

        return await db.Transactions.AnyAsync(transaction => transaction.Id == transactionId, cancellationToken)
            ? TypedResults.Conflict()
            : TypedResults.NotFound();
    }
}
