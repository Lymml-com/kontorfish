using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Kontorfish.Api.Common.RecurringTransactions;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Transactions.EditTransaction;

public sealed class EditTransactionHandler(KontorfishDbContext db, TimeProvider time)
{
    /// <summary>What an edit does to the other side of a transfer.</summary>
    private enum OtherSideChange
    {
        /// <summary>There is none, before or after: it stays an expense or income.</summary>
        None,

        /// <summary>An expense or income becomes a transfer.</summary>
        Added,

        /// <summary>It stays a transfer, whose other side gets the new amount and can move to another Account.</summary>
        Kept,

        /// <summary>A transfer becomes an expense or income.</summary>
        Deleted,
    }

    public async Task<Results<NoContent, InvalidInput, NotFound, Conflict>> HandleAsync(
        Guid userId, Guid transactionId, EditTransactionRequest request, CancellationToken cancellationToken)
    {
        // Before the input, so that nobody learns from an error that the transaction exists.
        if (await FindSavedAsync(userId, transactionId, cancellationToken) is not { } before)
        {
            return TypedResults.NotFound();
        }

        if (before.Version != request.Version || before.Other?.Version != request.OtherVersion)
        {
            return TypedResults.Conflict();
        }

        var accounts = await db.AccountsOf(userId)
            .Where(account => account.Id == request.AccountId || account.Id == request.OtherAccountId)
            .Select(account => new PickedAccount(account.Id, account.Name, new AccountScope(account.WorkspaceId, account.Currency)))
            .ToListAsync(cancellationToken);
        var to = accounts.SingleOrDefault(account => account.Id == request.AccountId);
        var otherTo = accounts.SingleOrDefault(account => account.Id == request.OtherAccountId);
        List<InputError> accountErrors = [.. CheckAccounts(request, before, to, otherTo)];
        if (!request.TryRead(before.Scope.Currency, time.GetUtcNow(), out var details, out var errors) || accountErrors.Count > 0)
        {
            return new InvalidInput([.. accountErrors, .. errors]);
        }

        var change = (before.Other, request.OtherAccountId) switch
        {
            (null, null) => OtherSideChange.None,
            (null, _) => OtherSideChange.Added,
            (_, null) => OtherSideChange.Deleted,
            _ => OtherSideChange.Kept,
        };
        if (await FindUnacceptedAsync(userId, request, before, change, details.Date, to, otherTo, cancellationToken)
            is { Count: > 0 } unaccepted)
        {
            return new InvalidInput(unaccepted);
        }

        // Waits for an overlapping change to either side, after which the versions no longer match.
        await using var dbTransaction = await db.Database.BeginTransactionAsync(cancellationToken);
        if (change is OtherSideChange.Added && before.RecurringTransactionId is { } recurringId)
        {
            await db.WaitForRecurringTransactionAsync(recurringId, cancellationToken);
        }

        if (await db.LockSidesAsync(transactionId, cancellationToken) is not { } sides)
        {
            // It has been deleted since.
            return TypedResults.NotFound();
        }

        // If they match, there is another side exactly if there was one before, as `change` says.
        if (!sides.AreAsRead(request.Version, request.OtherVersion))
        {
            return TypedResults.Conflict();
        }

        // An Account that the User can't reach has been rejected above.
        await SaveAsync(sides, request, details, change, to!.Scope.WorkspaceId, cancellationToken);
        await dbTransaction.CommitAsync(cancellationToken);
        return TypedResults.NoContent();
    }

    private Task<SavedTransaction?> FindSavedAsync(Guid userId, Guid transactionId, CancellationToken cancellationToken) =>
        db.TransactionsOf(userId, TransactionType.Ordinary)
            .Where(transaction => transaction.Id == transactionId)
            .WithOtherSides(db)
            .Join(
                db.Accounts,
                sides => sides.Transaction.AccountId,
                account => account.Id,
                (sides, account) => new SavedTransaction(
                    sides.Transaction.AccountId,
                    new AccountScope(account.WorkspaceId, account.Currency),
                    sides.Transaction.Date,
                    sides.Transaction.Version,
                    sides.Transaction.RecurringTransactionId,
                    sides.Other == null || sides.OtherAccount == null
                        ? null
                        : new SavedOtherSide(
                            sides.OtherAccount.Id, sides.OtherAccount.Name, sides.Other.Date, sides.Other.Version)))
            .SingleOrDefaultAsync(cancellationToken);

    /// <summary>Saves both sides, which have to be locked. The caller commits.</summary>
    private async Task SaveAsync(
        TransactionSides sides,
        EditTransactionRequest request,
        TransactionDetails details,
        OtherSideChange change,
        Guid workspaceId,
        CancellationToken cancellationToken)
    {
        var (previousPayeeId, previousWorkspaceId) = (sides.Transaction.PayeeId, sides.Transaction.PayeeWorkspaceId);
        if (previousWorkspaceId is { } previous)
        {
            // Both at once, because the payee is looked up in the Workspace of the new Account.
            await db.LockPayeesAsync([previous, workspaceId], cancellationToken);
        }

        var payee = details.Payee is { } name ? await db.FindOrCreatePayeeAsync(request.AccountId, name, cancellationToken) : null;
        var (payeeId, payeeWorkspaceId) = (payee?.Id, payee?.WorkspaceId);
        var otherId = sides.Other?.Id;
        var linkedId = change is OtherSideChange.Kept ? otherId : null;
        // Also writes what stays the same, because every edit counts as a change (ADR 0016).
        await db.Transactions
            .Where(transaction => transaction.Id == sides.Transaction.Id)
            .ExecuteUpdateAsync(
                update => update
                    .SetProperty(transaction => transaction.AccountId, request.AccountId)
                    .SetProperty(transaction => transaction.Amount, details.Amount)
                    .SetProperty(transaction => transaction.Date, details.Date)
                    .SetProperty(transaction => transaction.Title, details.Title)
                    .SetProperty(transaction => transaction.PayeeId, payeeId)
                    .SetProperty(transaction => transaction.PayeeWorkspaceId, payeeWorkspaceId)
                    .SetProperty(transaction => transaction.Description, details.Description)
                    .SetProperty(transaction => transaction.OtherSideId, linkedId),
                cancellationToken);
        if (previousPayeeId is { } previousId && previousId != payeeId)
        {
            await db.DeleteUnusedPayeesAsync([previousId], cancellationToken);
        }

        var other = db.Transactions.Where(transaction => transaction.Id == otherId);
        switch (change)
        {
            case OtherSideChange.Added:
                // It was read before the update.
                await db.Entry(sides.Transaction).ReloadAsync(cancellationToken);
                db.AddOtherSide(sides.Transaction, request.OtherAccountId!.Value);
                await db.SaveChangesAsync(cancellationToken);
                break;
            case OtherSideChange.Kept:
                // Keeps its date and texts, because the sides share only the amount (ADR 0017).
                await other.ExecuteUpdateAsync(
                    update => update
                        .SetProperty(transaction => transaction.AccountId, request.OtherAccountId!.Value)
                        .SetProperty(transaction => transaction.Amount, -details.Amount),
                    cancellationToken);
                break;
            case OtherSideChange.Deleted:
                await other.ExecuteDeleteAsync(cancellationToken);
                break;
        }
    }

    private static IEnumerable<InputError> CheckAccounts(
        EditTransactionRequest request, SavedTransaction before, PickedAccount? to, PickedAccount? otherTo)
    {
        if (AccountChange.Check(before.Scope, to?.Scope) is { } error)
        {
            yield return error;
        }

        if (request.OtherAccountId is not { } otherAccountId)
        {
            yield break;
        }

        foreach (var otherError in OtherAccountInput.Check(
            request.AccountId, before.Scope, otherAccountId, otherTo?.Scope, request.Payee))
        {
            yield return otherError;
        }
    }

    /// <summary>
    /// What the User has to accept first: that the other side is deleted, and each side that ends up before the start of its
    /// Account.
    /// </summary>
    private async Task<List<InputError>> FindUnacceptedAsync(
        Guid userId,
        EditTransactionRequest request,
        SavedTransaction before,
        OtherSideChange change,
        DateOnly date,
        PickedAccount? to,
        PickedAccount? otherTo,
        CancellationToken cancellationToken)
    {
        List<InputError> unaccepted = [];
        if (change is OtherSideChange.Deleted && !request.AcceptOtherSideDeletion)
        {
            unaccepted.Add(new InputError(
                OtherAccountInput.Field,
                "transfer.deletesOtherSide",
                new Dictionary<string, object> { ["account"] = before.Other!.AccountName },
                "Without the other Account, the transaction in it is deleted. Send acceptOtherSideDeletion to save it anyway."));
        }

        if (request.AcceptBeforeStart)
        {
            return unaccepted;
        }

        await WarnAsync(request.AccountId, date, date != before.Date || request.AccountId != before.AccountId, to);
        if (request.OtherAccountId is { } otherAccountId)
        {
            // The date of an existing other side stays, so only a new Account can start after it. A new side gets this one's.
            await WarnAsync(otherAccountId, before.Other?.Date ?? date, otherAccountId != before.Other?.AccountId, otherTo);
        }

        return unaccepted;

        async Task WarnAsync(Guid accountId, DateOnly sideDate, bool changed, PickedAccount? account)
        {
            var start = await db.StartOfAsync(userId, accountId, cancellationToken);
            // Only an ordinary transaction that stays one has a single Account that it can be about.
            var name = change is OtherSideChange.None ? null : account?.Name;
            if (BeforeStart.CheckTransaction(start, sideDate, changed, name) is { } warning)
            {
                unaccepted.Add(warning);
            }
        }
    }

    /// <summary>An Account that the request names and the User can reach.</summary>
    private sealed record PickedAccount(Guid Id, string Name, AccountScope Scope);

    /// <summary>What was saved. <paramref name="Other"/> is <c>null</c> unless it is one side of a transfer.</summary>
    private sealed record SavedTransaction(
        Guid AccountId, AccountScope Scope, DateOnly Date, uint Version, Guid? RecurringTransactionId, SavedOtherSide? Other);

    private sealed record SavedOtherSide(Guid AccountId, string AccountName, DateOnly Date, uint Version);
}
