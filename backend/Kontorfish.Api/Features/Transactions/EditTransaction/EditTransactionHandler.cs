using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Kontorfish.Api.Common.RecurringTransactions;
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
                    new AccountScope(side.account.WorkspaceId, side.account.Currency),
                    side.transaction.Date,
                    side.transaction.Version,
                    side.transaction.RecurringTransactionId,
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

        var to = await FindAccountAsync(userId, request.AccountId, cancellationToken);
        var added = !before.IsTransfer && request.OtherAccountId is { } pickedId
            ? await FindAccountAsync(userId, pickedId, cancellationToken)
            : null;
        List<InputError> accountErrors = [.. CheckAccounts(request, before, to?.Scope, added?.Scope)];
        if (!request.TryRead(before.Scope.Currency, time.GetUtcNow(), out var details, out var errors) || accountErrors.Count > 0)
        {
            return new InvalidInput([.. accountErrors, .. errors]);
        }

        if (!request.AcceptBeforeStart)
        {
            var changed = details.Date != before.Date || request.AccountId != before.AccountId;
            InputError?[] warnings =
            [
                await WarnBeforeStartAsync(userId, to!, details.Date, changed, request.OtherAccountId is not null, cancellationToken),
                // The other side is new there, whatever changes on this one.
                added is null ? null : await WarnBeforeStartAsync(userId, added, details.Date, true, true, cancellationToken),
            ];
            if (warnings.OfType<InputError>().ToArray() is { Length: > 0 } found)
            {
                return new InvalidInput(found);
            }
        }

        // Waits for an overlapping change to either side, after which the versions no longer match.
        await using var dbTransaction = await db.Database.BeginTransactionAsync(cancellationToken);
        if (added is not null && before.RecurringTransactionId is { } recurringId)
        {
            await db.WaitForRecurringTransactionAsync(recurringId, cancellationToken);
        }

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

        if (added is not null)
        {
            // It was read before the update.
            await db.Entry(sides.Transaction).ReloadAsync(cancellationToken);
            db.AddOtherSide(sides.Transaction, added.Id);
            await db.SaveChangesAsync(cancellationToken);
        }

        await dbTransaction.CommitAsync(cancellationToken);
        return TypedResults.NoContent();
    }

    private Task<FoundAccount?> FindAccountAsync(Guid userId, Guid accountId, CancellationToken cancellationToken) =>
        db.AccountsOf(userId)
            .Where(account => account.Id == accountId)
            .Select(account => new FoundAccount(
                account.Id, account.Name, new AccountScope(account.WorkspaceId, account.Currency)))
            .SingleOrDefaultAsync(cancellationToken);

    private async Task<InputError?> WarnBeforeStartAsync(
        Guid userId, FoundAccount account, DateOnly date, bool changed, bool isTransfer, CancellationToken cancellationToken) =>
        BeforeStart.CheckTransaction(
            await db.StartOfAsync(userId, account.Id, cancellationToken), date, changed, isTransfer ? account.Name : null);

    /// <param name="to">The Account it is saved with, or <c>null</c> if the User can't reach it.</param>
    /// <param name="added">The one picked to turn it into a transfer, or <c>null</c> if there is none or the User can't reach it.</param>
    private static IEnumerable<InputError> CheckAccounts(
        EditTransactionRequest request, SavedTransaction before, AccountScope? to, AccountScope? added)
    {
        if (before.IsTransfer && request.AccountId != before.AccountId)
        {
            yield return AccountsNotEditable("#/accountId");
        }
        else if (AccountChange.Check(before.Scope, to) is { } error)
        {
            yield return error;
        }

        if (!before.IsTransfer)
        {
            if (request.OtherAccountId is { } otherId)
            {
                foreach (var error in OtherAccountInput.Check(request.AccountId, before.Scope, otherId, added, request.Payee))
                {
                    yield return error;
                }
            }
        }
        else if (request.OtherAccountId != before.OtherAccountId)
        {
            yield return AccountsNotEditable("#/otherAccountId");
        }
        else if (OtherAccountInput.CheckPayee(request.Payee) is { } error)
        {
            yield return error;
        }
    }

    private static InputError AccountsNotEditable(string pointer) => new(
        pointer, "transfer.accountsNotEditable", "Which Accounts a transfer connects can't be changed.");

    private sealed record FoundAccount(Guid Id, string Name, AccountScope Scope);

    /// <summary>What was saved. The last two are <c>null</c> unless it is one side of a transfer.</summary>
    private sealed record SavedTransaction(
        Guid AccountId,
        AccountScope Scope,
        DateOnly Date,
        uint Version,
        Guid? RecurringTransactionId,
        Guid? OtherAccountId,
        uint? OtherVersion)
    {
        public bool IsTransfer => OtherAccountId is not null;
    }
}
