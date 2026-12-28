using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Kontorfish.Api.Common.RecurringTransactions;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.RecurringTransactions.EditRecurringTransaction;

public sealed class EditRecurringTransactionHandler(KontorfishDbContext db, TimeProvider time)
{
    public async Task<Results<NoContent, InvalidInput, NotFound, Conflict>> HandleAsync(
        Guid userId, Guid recurringTransactionId, EditRecurringTransactionRequest request, CancellationToken cancellationToken)
    {
        // Before the input, so that nobody learns from an error that it exists. Only what can't change is read here,
        // because the rest may be out of date once the lock is held.
        var from = await db.RecurringTransactionsOf(userId)
            .Where(recurring => recurring.Id == recurringTransactionId)
            .Join(
                db.Accounts,
                recurring => recurring.AccountId,
                account => account.Id,
                (recurring, account) => new AccountScope(account.WorkspaceId, account.Currency))
            .SingleOrDefaultAsync(cancellationToken);
        if (from is null)
        {
            return TypedResults.NotFound();
        }

        var to = await db.AccountsOf(userId)
            .Where(account => account.Id == request.AccountId)
            .Select(account => new AccountScope(account.WorkspaceId, account.Currency))
            .SingleOrDefaultAsync(cancellationToken);
        var other = request.OtherAccountId is { } otherId
            ? await db.AccountsOf(userId).SingleOrDefaultAsync(account => account.Id == otherId, cancellationToken)
            : null;

        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        if (await db.LockRecurringTransactionAsync(recurringTransactionId, cancellationToken) is not { } recurring)
        {
            // It has been deleted since.
            return TypedResults.NotFound();
        }

        // Before anything that is due is created, which would change the version itself.
        if (recurring.Version != request.Version)
        {
            return TypedResults.Conflict();
        }

        var errors = await db.CheckAndApplyEditAsync(
            recurring, request, from, to, other, time.GetUtcNow(), cancellationToken);
        if (errors.Count > 0)
        {
            // Without a commit, nothing of it stays saved.
            return new InvalidInput(errors);
        }

        // Even if nothing differs, because every edit has to change the version (ADR 0016).
        db.Entry(recurring).State = EntityState.Modified;
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return TypedResults.NoContent();
    }
}
