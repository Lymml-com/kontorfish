using System.Globalization;
using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.Common.TimeZones;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.RecurringTransactions.EditRecurringTransaction;

/// <summary>What an edit does to a recurring transaction.</summary>
public static class RecurringTransactionChange
{
    private const string NextDateField = "#/nextDate";

    // Its requests still name the payee only by its name (#147).
    private const string PayeeField = "#/payee";

    /// <summary>
    /// Changes the recurring transaction, if chosen also the transactions it has created, and creates what is due. Or says
    /// everything that is wrong with the input. Part of it is already saved then, so the caller holds the lock in a database
    /// transaction, and saves the rest and commits only if there are no errors.
    /// </summary>
    /// <param name="db">Has to track the recurring transaction.</param>
    /// <param name="recurring">The recurring transaction as the User saw it: its version is the one in the request.</param>
    /// <param name="request">What the User entered.</param>
    /// <param name="from">What decides which Accounts it can use, from the Account it belongs to.</param>
    /// <param name="to">The same from the requested Account, or <c>null</c> if the User can't reach it or it doesn't exist.</param>
    /// <param name="other">
    /// The requested other Account, or <c>null</c> if there is none, the User can't reach it or it doesn't exist.
    /// </param>
    /// <param name="now">The current moment.</param>
    /// <param name="cancellationToken">Cancels reading and saving.</param>
    public static async Task<IReadOnlyList<InputError>> CheckAndApplyEditAsync(
        this KontorfishDbContext db,
        RecurringTransaction recurring,
        EditRecurringTransactionRequest request,
        AccountScope from,
        AccountScope? to,
        Account? other,
        DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        var (shownNextDate, shownOriginalDay) = (recurring.NextDate, recurring.OriginalDay);
        if (request.ApplyTo is ApplyTo.All)
        {
            // Before the payees, whose lock has to be the last one.
            await db.LockCreatedAndOtherSidesAsync(recurring.Id, cancellationToken);
        }

        // What was due before the edit gets the values from before it, no matter whether the worker was on time.
        await db.CreateDueAsync(recurring, now, cancellationToken);
        // Now, so that they count as created below.
        await db.SaveChangesAsync(cancellationToken);

        var texts = TransactionTexts.Read(request.Title, request.Payee, request.Description, out var textErrors, PayeeField);
        InputError[] intervalErrors = [.. IntervalInput.Check(request.IntervalCount, request.IntervalUnit)];
        if (intervalErrors.Length == 0)
        {
            recurring.IntervalCount = (int)request.IntervalCount!.Value;
            recurring.IntervalUnit = request.IntervalUnit!.Value;
        }

        recurring.EndDate = request.EndDate;
        var today = TimeZoneInfo.FindSystemTimeZoneById(recurring.TimeZone).DayAt(now);
        InputError?[] found =
        [
            AccountChange.Check(from, to),
            DatedInput.CheckAmount(request.Amount, recurring.Currency),
            .. textErrors,
            CheckOtherAccount(request, to ?? from, other),
            .. PayeeInput.CheckOnlyOne(null, request.Payee, request.OtherAccountId, PayeeField),
            .. intervalErrors,
            CheckAndSetNextDate(recurring, request.NextDate, shownNextDate, shownOriginalDay, today),
        ];
        InputError[] errors = [.. found.OfType<InputError>()];
        if (errors.Length > 0)
        {
            return errors;
        }

        var payeeBefore = await db.LoadPayeeAsync(recurring, cancellationToken);
        if (await db.IsNameOfAsync(payeeBefore, texts.Payee, cancellationToken))
        {
            // Another spelling means the same payee, which keeps its own.
            texts = texts with { Payee = payeeBefore?.Name };
        }

        // With an Account before or after, the new other side is only for the future, so that no other Account's past changes.
        var changesOtherAccount = recurring.OtherAccountId != other?.Id;
        var before = new PassedOn(
            recurring.Amount, new TransactionTexts(recurring.Title, payeeBefore?.Name, recurring.Description));
        var after = new PassedOn(
            request.Amount!.Value, changesOtherAccount ? texts with { Payee = payeeBefore?.Name } : texts);
        if (after != before)
        {
            var created = db.CreatedBy(recurring.Id);
            var onlyPayeeChanges = after == before with { Texts = before.Texts with { Payee = after.Texts.Payee } };
            var affected = onlyPayeeChanges ? created.WithoutTransfers() : created;
            if (request.ApplyTo is null && await affected.CountAsync(cancellationToken) is > 0 and var count)
            {
                return [ApplyToMissing(count)];
            }

            if (request.ApplyTo is ApplyTo.All)
            {
                if (after.Amount != before.Amount)
                {
                    await db.OverwriteAmountAsync(recurring.Id, after.Amount, cancellationToken);
                }

                await OverwriteTextsAsync(created, before.Texts, after.Texts, cancellationToken);
                await OverwriteTextsAsync(db.OtherSidesOf(created), before.Texts, after.Texts, cancellationToken);
            }
        }

        recurring.AccountId = request.AccountId;
        recurring.Amount = after.Amount;
        recurring.Title = texts.Title;
        recurring.Description = texts.Description;
        // Before the payee, which is saved at once and can't be there together with another Account.
        recurring.ChangeOtherAccount(other);
        if (texts.Payee != payeeBefore?.Name)
        {
            await db.ChangePayeeAsync(
                recurring, texts.Payee, request.ApplyTo is ApplyTo.All && !changesOtherAccount, cancellationToken);
        }

        await db.CreateDueAsync(recurring, now, cancellationToken);
        return [];
    }

    /// <summary>What a recurring transaction passes on to those it creates and that can be changed there afterwards.</summary>
    private sealed record PassedOn(long Amount, TransactionTexts Texts);

    /// <summary>Both sides of a transfer always have opposite amounts (ADR 0017). The caller has locked them.</summary>
    private static async Task OverwriteAmountAsync(
        this KontorfishDbContext db, Guid recurringId, long amount, CancellationToken cancellationToken)
    {
        var created = db.CreatedBy(recurringId);
        await created.ExecuteUpdateAsync(
            update => update.SetProperty(transaction => transaction.Amount, amount), cancellationToken);
        await db.OtherSidesOf(created).ExecuteUpdateAsync(
            update => update.SetProperty(transaction => transaction.Amount, -amount), cancellationToken);
    }

    /// <summary>
    /// Sets only what the edit changes, so that other corrections stay. The caller has locked the transactions.
    /// </summary>
    private static async Task OverwriteTextsAsync(
        IQueryable<Transaction> transactions, TransactionTexts before, TransactionTexts after, CancellationToken cancellationToken)
    {
        if (after.Title != before.Title)
        {
            await transactions.ExecuteUpdateAsync(
                update => update.SetProperty(transaction => transaction.Title, after.Title), cancellationToken);
        }

        if (after.Description != before.Description)
        {
            await transactions.ExecuteUpdateAsync(
                update => update.SetProperty(transaction => transaction.Description, after.Description), cancellationToken);
        }
    }

    /// <summary>
    /// Finds or creates the payee, gives it to the recurring transaction and, for all, to every created transaction it applies
    /// to, and deletes those that nothing names any more. Saves everything. For all, the caller has locked the transactions.
    /// </summary>
    private static async Task ChangePayeeAsync(
        this KontorfishDbContext db, RecurringTransaction recurring, string? name, bool forAll, CancellationToken cancellationToken)
    {
        await db.LockPayeesOfAccountAsync(recurring.AccountId, cancellationToken);
        List<Guid> previousIds = recurring.PayeeId is { } previousId ? [previousId] : [];
        recurring.ChangePayee(await db.FindOrCreatePayeeAsync(recurring.AccountId, name, cancellationToken));
        if (forAll)
        {
            var affected = db.CreatedBy(recurring.Id).WithoutTransfers();
            previousIds.AddRange(await affected
                .Where(transaction => transaction.PayeeId != null)
                .Select(transaction => transaction.PayeeId!.Value)
                .Distinct()
                .ToListAsync(cancellationToken));
            await affected.ExecuteUpdateAsync(update => update.SetPayee(recurring.Payee), cancellationToken);
        }

        await db.SaveChangesAsync(cancellationToken);
        await db.DeleteUnusedPayeesAsync(previousIds, cancellationToken);
    }

    /// <summary>Those that a new payee applies to. A transfer has another Account instead.</summary>
    private static IQueryable<Transaction> WithoutTransfers(this IQueryable<Transaction> created) =>
        created.Where(transaction => transaction.OtherSideId == null);

    private static InputError? CheckOtherAccount(
        EditRecurringTransactionRequest request, AccountScope own, Account? other) =>
        request.OtherAccountId is { } otherId
            ? OtherAccountInput.Check(
                request.AccountId,
                own,
                otherId,
                other is null ? null : new AccountScope(other.WorkspaceId, other.Currency))
            : null;

    private static InputError? CheckAndSetNextDate(
        RecurringTransaction recurring, DateOnly? next, DateOnly shown, int shownOriginalDay, DateOnly today)
    {
        if (next is not { } date)
        {
            return new InputError(NextDateField, "nextDate.missing", "The next date is missing.");
        }

        var latest = today.AddYears(TransactionInput.MaxYearsAhead);
        // The current one can be later, after a long interval.
        if (date > latest && date != recurring.NextDate)
        {
            return new InputError(
                NextDateField,
                "nextDate.tooLate",
                new Dictionary<string, object> { ["max"] = latest },
                string.Create(CultureInfo.InvariantCulture, $"The next date can't be after {latest:yyyy-MM-dd}."));
        }

        if (date == shown)
        {
            recurring.ContinueFrom(date, shownOriginalDay);
            // Otherwise, one that continues would fill the gap.
            return recurring.NextDate < today && !recurring.IsEnded ? BeforeToday(today) : null;
        }

        if (date < today)
        {
            return BeforeToday(today);
        }

        if (date <= recurring.LastHandledDate)
        {
            return new InputError(
                NextDateField,
                "nextDate.alreadyHandled",
                new Dictionary<string, object> { ["last"] = recurring.LastHandledDate },
                string.Create(
                    CultureInfo.InvariantCulture,
                    $"The next date has to be after {recurring.LastHandledDate:yyyy-MM-dd}, the last one already handled."));
        }

        recurring.StartAnewOn(date);
        return null;
    }

    private static InputError ApplyToMissing(int count) => new(
        "#/applyTo",
        "applyTo.missing",
        new Dictionary<string, object> { ["count"] = count },
        string.Create(
            CultureInfo.InvariantCulture,
            $"Choose whether the change applies to future transactions only or also to {count} already created."));

    private static InputError BeforeToday(DateOnly today) => new(
        NextDateField,
        "nextDate.beforeToday",
        new Dictionary<string, object> { ["min"] = today },
        string.Create(CultureInfo.InvariantCulture, $"The next date can't be before {today:yyyy-MM-dd}."));
}
