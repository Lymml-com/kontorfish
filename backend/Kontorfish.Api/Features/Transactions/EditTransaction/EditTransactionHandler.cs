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
                (transaction, account) => new { transaction, account })
            .LeftJoin(
                db.Transactions,
                side => side.transaction.OtherSideId,
                other => other.Id,
                (side, other) => new SavedTransaction(
                    side.transaction.AccountId,
                    side.account.Name,
                    new AccountScope(side.account.WorkspaceId, side.account.Currency),
                    side.transaction.Date,
                    side.transaction.Version,
                    other == null ? null : other.AccountId,
                    other == null ? null : other.Version))
            .SingleOrDefaultAsync(cancellationToken);
        if (before is null)
        {
            return TypedResults.NotFound();
        }

        if (before.Version != request.Version || before.OtherVersion != request.OtherVersion)
        {
            return TypedResults.Conflict();
        }

        var to = await db.AccountsOf(userId)
            .Where(account => account.Id == request.AccountId)
            .Select(account => new AccountScope(account.WorkspaceId, account.Currency))
            .SingleOrDefaultAsync(cancellationToken);
        List<InputError> accountErrors = [.. CheckAccounts(request, before, to)];
        if (!request.TryRead(before.Scope.Currency, time.GetUtcNow(), out var details, out var errors) || accountErrors.Count > 0)
        {
            return new InvalidInput([.. accountErrors, .. errors]);
        }

        var changed = details.Date != before.Date || request.AccountId != before.AccountId;
        if (!request.AcceptBeforeStart
            && BeforeStart.CheckTransaction(
                await db.StartOfAsync(userId, request.AccountId, cancellationToken),
                details.Date,
                changed,
                before.IsTransfer ? before.AccountName : null) is { } warning)
        {
            return new InvalidInput(warning);
        }

        // Waits for an overlapping change to either side, after which the versions no longer match.
        await using var dbTransaction = await db.Database.BeginTransactionAsync(cancellationToken);
        if (await db.LockSidesAsync(transactionId, cancellationToken) is not { } sides)
        {
            // It has been deleted since.
            return TypedResults.NotFound();
        }

        if (!sides.AreAsRead(request.Version, request.OtherVersion))
        {
            return TypedResults.Conflict();
        }

        // Also writes what stays the same, because every edit counts as a change (ADR 0016).
        await db.Transactions
            .Where(transaction => transaction.Id == transactionId)
            .ExecuteUpdateAsync(
                update => update
                    .SetProperty(transaction => transaction.AccountId, request.AccountId)
                    .SetProperty(transaction => transaction.Amount, details.Amount)
                    .SetProperty(transaction => transaction.Date, details.Date)
                    .SetProperty(transaction => transaction.Title, details.Title)
                    .SetProperty(transaction => transaction.Payee, details.Payee)
                    .SetProperty(transaction => transaction.Description, details.Description),
                cancellationToken);
        if (sides.Other is { } otherSide)
        {
            // The sides share only the amount (ADR 0017).
            await db.Transactions
                .Where(transaction => transaction.Id == otherSide.Id)
                .ExecuteUpdateAsync(
                    update => update.SetProperty(transaction => transaction.Amount, -details.Amount), cancellationToken);
        }

        await dbTransaction.CommitAsync(cancellationToken);
        return TypedResults.NoContent();
    }

    private static IEnumerable<InputError> CheckAccounts(EditTransactionRequest request, SavedTransaction before, AccountScope? to)
    {
        if (before.IsTransfer && request.AccountId != before.AccountId)
        {
            yield return AccountsNotEditable("#/accountId");
        }
        else if (AccountChange.Check(before.Scope, to) is { } error)
        {
            yield return error;
        }

        if (request.OtherAccountId != before.OtherAccountId)
        {
            yield return AccountsNotEditable("#/otherAccountId");
        }
        else if (before.IsTransfer && OtherAccountInput.CheckPayee(request.Payee) is { } error)
        {
            yield return error;
        }
    }

    private static InputError AccountsNotEditable(string pointer) => new(
        pointer,
        "transfer.accountsNotEditable",
        "Which Accounts a transfer connects can't be changed, and an existing transaction can't become a transfer.");

    /// <summary>What was saved. The last two are <c>null</c> unless it is one side of a transfer.</summary>
    private sealed record SavedTransaction(
        Guid AccountId,
        string AccountName,
        AccountScope Scope,
        DateOnly Date,
        uint Version,
        Guid? OtherAccountId,
        uint? OtherVersion)
    {
        public bool IsTransfer => OtherAccountId is not null;
    }
}
