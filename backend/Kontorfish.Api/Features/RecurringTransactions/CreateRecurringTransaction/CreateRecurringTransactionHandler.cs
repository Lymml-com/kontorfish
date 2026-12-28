using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.Common.TimeZones;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.RecurringTransactions.CreateRecurringTransaction;

public sealed class CreateRecurringTransactionHandler(KontorfishDbContext db, TimeProvider time)
{
    public async Task<Results<Created<CreateRecurringTransactionResponse>, InvalidInput, NotFound>> HandleAsync(
        Guid userId, Guid accountId, CreateRecurringTransactionRequest request, CancellationToken cancellationToken)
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

        // The same moment for both, so that a first date that was today when checked is also created.
        var now = time.GetUtcNow();
        TimeZoneName.TryFind(request.TimeZone, DatedInput.TimeZoneField, out var timeZone, out var timeZoneError);
        var texts = TransactionTexts.Read(request.Title, request.PayeeName, request.Description, out var textErrors);
        InputError?[] found =
        [
            DatedInput.CheckAmount(request.Amount, account.Currency),
            .. textErrors,
            CheckOther(request, account, other),
            .. PayeeInput.CheckOnlyOne(request.PayeeId, request.PayeeName, request.OtherAccountId),
            .. IntervalInput.Check(request.IntervalCount, request.IntervalUnit),
            .. FirstDates.Check(request.FirstDate, request.EndDate, timeZone?.DayAt(now)),
            timeZoneError,
        ];
        InputError[] errors = [.. found.OfType<InputError>()];
        if (errors.Length > 0)
        {
            return new InvalidInput(errors);
        }

        // Keeps the payee from being deleted until the recurring transaction that names it is saved.
        await using var dbTransaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var reference = PayeeReference.From(request.PayeeId, texts.Payee);
        var payee = await db.ResolvePayeeAsync(account.Id, reference, cancellationToken);
        if (payee is null && reference is not null)
        {
            return new InvalidInput(PayeeInput.Unknown);
        }

        var firstDate = request.FirstDate!.Value;
        var recurring = new RecurringTransaction
        {
            AccountId = account.Id,
            Amount = request.Amount!.Value,
            Currency = account.Currency,
            Title = texts.Title,
            Payee = payee,
            Description = texts.Description,
            IntervalCount = (int)request.IntervalCount!.Value,
            IntervalUnit = request.IntervalUnit!.Value,
            NextDate = firstDate,
            OriginalDay = firstDate.Day,
            EndDate = request.EndDate,
            TimeZone = request.TimeZone,
        };
        recurring.ChangeOtherAccount(other);
        db.RecurringTransactions.Add(recurring);
        await db.CreateDueAsync(recurring, now, cancellationToken);
        await db.SaveChangesAsync(cancellationToken);
        await dbTransaction.CommitAsync(cancellationToken);
        return TypedResults.Created((string?)null, new CreateRecurringTransactionResponse(recurring.Id));
    }

    private static InputError? CheckOther(
        CreateRecurringTransactionRequest request, Account account, Account? other) =>
        request.OtherAccountId is { } otherId
            ? OtherAccountInput.Check(account.Id, ScopeOf(account), otherId, other is null ? null : ScopeOf(other))
            : null;

    private static AccountScope ScopeOf(Account account) => new(account.WorkspaceId, account.Currency);
}
