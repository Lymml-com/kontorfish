using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Transactions.EditTransaction;

public sealed class EditTransactionHandler(KontorfishDbContext db, TimeProvider time)
{
    public async Task<Results<NoContent, InvalidInput, NotFound>> HandleAsync(
        Guid userId, Guid transactionId, EditTransactionRequest request, CancellationToken cancellationToken)
    {
        var found = db.TransactionsOf(userId, TransactionType.Ordinary).Where(transaction => transaction.Id == transactionId);

        // Before the input, so that nobody learns from an error that the transaction exists.
        var before = await found
            .Join(
                db.Accounts,
                transaction => transaction.AccountId,
                account => account.Id,
                (transaction, account) => new
                {
                    Scope = new AccountScope(account.WorkspaceId, account.Currency),
                    transaction.AccountId,
                    transaction.Date,
                })
            .SingleOrDefaultAsync(cancellationToken);
        if (before is null)
        {
            return TypedResults.NotFound();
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

        // Always writes every field. SaveChanges writes only those that differ from what was read, which could mix two
        // overlapping edits.
        var updated = await found.ExecuteUpdateAsync(
            update => update
                .SetProperty(transaction => transaction.AccountId, request.AccountId)
                .SetProperty(transaction => transaction.Amount, details.Amount)
                .SetProperty(transaction => transaction.Date, details.Date)
                .SetProperty(transaction => transaction.Title, details.Title)
                .SetProperty(transaction => transaction.Payee, details.Payee)
                .SetProperty(transaction => transaction.Description, details.Description),
            cancellationToken);

        // It may have been deleted since it was read.
        return updated == 0 ? TypedResults.NotFound() : TypedResults.NoContent();
    }
}
