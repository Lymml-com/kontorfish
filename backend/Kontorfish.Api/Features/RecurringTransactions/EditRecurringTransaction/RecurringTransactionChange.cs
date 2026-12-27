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

    /// <summary>
    /// Changes the recurring transaction, if chosen also the transactions it has created, and creates what is due. Or says
    /// everything that is wrong with the input. Part of it is already saved then, so the caller holds the lock in a database
    /// transaction, and saves the rest and commits only if there are no errors.
    /// </summary>
    /// <param name="db">Has to track the recurring transaction.</param>
    /// <param name="recurring">The recurring transaction as the User saw it: its version is the one in the request.</param>
    /// <param name="request">What the User entered.</param>
    /// <param name="accountError">What is wrong with the Account, if anything.</param>
    /// <param name="now">The current moment.</param>
    /// <param name="cancellationToken">Cancels reading and saving.</param>
    public static async Task<IReadOnlyList<InputError>> CheckAndApplyEditAsync(
        this KontorfishDbContext db,
        RecurringTransaction recurring,
        EditRecurringTransactionRequest request,
        InputError? accountError,
        DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        var (shownNextDate, shownOriginalDay) = (recurring.NextDate, recurring.OriginalDay);
        // What was due before the edit gets the values from before it, no matter whether the worker was on time.
        db.CreateDue(recurring, now);
        // Now, so that they count as created below.
        await db.SaveChangesAsync(cancellationToken);

        var texts = TransactionTexts.Read(request.Title, request.Payee, request.Description, out var textErrors);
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
            accountError,
            DatedInput.CheckAmount(request.Amount, recurring.Currency),
            .. textErrors,
            .. intervalErrors,
            CheckAndSetNextDate(recurring, request.NextDate, shownNextDate, shownOriginalDay, today),
        ];
        InputError[] errors = [.. found.OfType<InputError>()];
        if (errors.Length > 0)
        {
            return errors;
        }

        var before = new PassedOn(
            recurring.Amount, new TransactionTexts(recurring.Title, recurring.Payee, recurring.Description));
        var after = new PassedOn(request.Amount!.Value, texts);
        if (after != before)
        {
            var created = db.Transactions.Where(transaction => transaction.RecurringTransactionId == recurring.Id);
            if (request.ApplyTo is null && await created.CountAsync(cancellationToken) is > 0 and var count)
            {
                return [ApplyToMissing(count)];
            }

            if (request.ApplyTo is ApplyTo.All)
            {
                await OverwriteAsync(created, before, after, cancellationToken);
            }
        }

        recurring.AccountId = request.AccountId;
        recurring.Amount = after.Amount;
        recurring.Title = texts.Title;
        recurring.Payee = texts.Payee;
        recurring.Description = texts.Description;
        db.CreateDue(recurring, now);
        return [];
    }

    /// <summary>What a recurring transaction passes on to those it creates and that can be changed there afterwards.</summary>
    private sealed record PassedOn(long Amount, TransactionTexts Texts);

    /// <summary>Sets only what the edit changes, so that other corrections stay.</summary>
    private static Task<int> OverwriteAsync(
        IQueryable<Transaction> created, PassedOn before, PassedOn after, CancellationToken cancellationToken) =>
        created.ExecuteUpdateAsync(
            update =>
            {
                if (after.Amount != before.Amount)
                {
                    update.SetProperty(transaction => transaction.Amount, after.Amount);
                }

                if (after.Texts.Title != before.Texts.Title)
                {
                    update.SetProperty(transaction => transaction.Title, after.Texts.Title);
                }

                if (after.Texts.Payee != before.Texts.Payee)
                {
                    update.SetProperty(transaction => transaction.Payee, after.Texts.Payee);
                }

                if (after.Texts.Description != before.Texts.Description)
                {
                    update.SetProperty(transaction => transaction.Description, after.Texts.Description);
                }
            },
            cancellationToken);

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
            $"Choose whether the change applies to future transactions only or also to the {count} already created."));

    private static InputError BeforeToday(DateOnly today) => new(
        NextDateField,
        "nextDate.beforeToday",
        new Dictionary<string, object> { ["min"] = today },
        string.Create(CultureInfo.InvariantCulture, $"The next date can't be before {today:yyyy-MM-dd}."));
}
