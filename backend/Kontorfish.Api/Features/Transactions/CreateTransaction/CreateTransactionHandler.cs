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

        var other = request.OtherAccountId is { } otherId
            ? await db.AccountsOf(userId).SingleOrDefaultAsync(account => account.Id == otherId, cancellationToken)
            : null;

        var now = time.GetUtcNow().ToUniversalTime();
        var otherError = CheckOther(request, account, other);
        if (!request.TryRead(account.Currency, now, out var details, out var errors) || otherError is not null)
        {
            return new InvalidInput(otherError is null ? errors : [.. errors, otherError]);
        }

        if (!request.AcceptBeforeStart
            && await WarnBeforeStartAsync(userId, account, other, details.Date, cancellationToken) is { Count: > 0 } warnings)
        {
            return new InvalidInput(warnings);
        }

        // Keeps the payee from being deleted until the transaction that names it is saved.
        await using var dbTransaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var payee = await db.ResolvePayeeAsync(account.Id, details.Payee, cancellationToken);
        if (payee is null && details.Payee is not null)
        {
            return new InvalidInput(PayeeInput.Unknown);
        }

        var transaction = new Transaction
        {
            AccountId = account.Id,
            Type = TransactionType.Ordinary,
            Date = details.Date,
            Amount = details.Amount,
            Currency = account.Currency,
            Title = details.Title,
            Payee = payee,
            Description = details.Description,
            CreatedAt = now,
            TimeZone = request.TimeZone,
        };
        db.Transactions.Add(transaction);
        if (other is not null)
        {
            db.AddOtherSide(transaction, other.Id);
        }

        await db.SaveChangesAsync(cancellationToken);
        await dbTransaction.CommitAsync(cancellationToken);
        return TypedResults.Created((string?)null, new CreateTransactionResponse(transaction.Id));
    }

    private static InputError? CheckOther(CreateTransactionRequest request, Account account, Account? other) =>
        request.OtherAccountId is { } otherId
            ? OtherAccountInput.Check(account.Id, ScopeOf(account), otherId, other is null ? null : ScopeOf(other))
            : null;

    private static AccountScope ScopeOf(Account account) => new(account.WorkspaceId, account.Currency);

    /// <summary>One warning for each Account that starts after the day.</summary>
    private async Task<List<InputError>> WarnBeforeStartAsync(
        Guid userId, Account account, Account? other, DateOnly date, CancellationToken cancellationToken)
    {
        List<InputError> warnings = [];
        foreach (var affected in other is null ? [account] : (Account[])[account, other])
        {
            var start = await db.StartOfAsync(userId, affected.Id, cancellationToken);
            if (BeforeStart.CheckTransaction(start, date, changed: true, other is null ? null : affected.Name) is { } warning)
            {
                warnings.Add(warning);
            }
        }

        return warnings;
    }
}
