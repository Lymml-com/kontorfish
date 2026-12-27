using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Kontorfish.Api.Common.RecurringTransactions;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Transactions.EditTransaction;

public sealed class EditTransactionHandler(KontorfishDbContext db, TimeProvider time)
{
    private const string OtherAccountField = "#/otherAccountId";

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
                (side, other) => new { side.transaction, side.account, other })
            .LeftJoin(
                db.Accounts,
                sides => sides.other == null ? null : (Guid?)sides.other.AccountId,
                account => account.Id,
                (sides, otherAccount) => new SavedTransaction(
                    sides.transaction.AccountId,
                    new AccountScope(sides.account.WorkspaceId, sides.account.Currency),
                    sides.transaction.Date,
                    sides.transaction.Version,
                    sides.transaction.RecurringTransactionId,
                    sides.other == null || otherAccount == null
                        ? null
                        : new SavedOtherSide(otherAccount.Id, otherAccount.Name, sides.other.Date, sides.other.Version)))
            .SingleOrDefaultAsync(cancellationToken);
        if (before is null)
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

        if (await FindUnacceptedAsync(userId, request, before, details.Date, to, otherTo, cancellationToken)
            is { Count: > 0 } unaccepted)
        {
            return new InvalidInput(unaccepted);
        }

        // Waits for an overlapping change to either side, after which the versions no longer match.
        await using var dbTransaction = await db.Database.BeginTransactionAsync(cancellationToken);
        if (before.Other is null && request.OtherAccountId is not null && before.RecurringTransactionId is { } recurringId)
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

        var otherSideId = request.OtherAccountId is null ? null : sides.Other?.Id;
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
                    .SetProperty(transaction => transaction.Description, details.Description)
                    .SetProperty(transaction => transaction.OtherSideId, otherSideId),
                cancellationToken);
        if (sides.Other is { } otherSide)
        {
            var other = db.Transactions.Where(transaction => transaction.Id == otherSide.Id);
            if (request.OtherAccountId is { } otherAccountId)
            {
                // Keeps its date and texts, because the sides share only the amount (ADR 0017).
                await other.ExecuteUpdateAsync(
                    update => update
                        .SetProperty(transaction => transaction.AccountId, otherAccountId)
                        .SetProperty(transaction => transaction.Amount, -details.Amount),
                    cancellationToken);
            }
            else
            {
                await other.ExecuteDeleteAsync(cancellationToken);
            }
        }
        else if (request.OtherAccountId is { } addedIn)
        {
            // It was read before the update.
            await db.Entry(sides.Transaction).ReloadAsync(cancellationToken);
            db.AddOtherSide(sides.Transaction, addedIn);
            await db.SaveChangesAsync(cancellationToken);
        }

        await dbTransaction.CommitAsync(cancellationToken);
        return TypedResults.NoContent();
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
        DateOnly date,
        PickedAccount? to,
        PickedAccount? otherTo,
        CancellationToken cancellationToken)
    {
        List<InputError> unaccepted = [];
        if (before.Other is { } deleted && request.OtherAccountId is null && !request.AcceptOtherSideDeletion)
        {
            unaccepted.Add(new InputError(
                OtherAccountField,
                "transfer.deletesOtherSide",
                new Dictionary<string, object> { ["account"] = deleted.AccountName },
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
            var name = before.Other is null && request.OtherAccountId is null ? null : account?.Name;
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
