using System.Globalization;
using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.Common.TimeZones;

namespace Kontorfish.Api.Features.RecurringTransactions.EditRecurringTransaction;

/// <summary>What an edit does to a recurring transaction.</summary>
public static class RecurringTransactionChange
{
    private const string NextDateField = "#/nextDate";

    /// <summary>
    /// Changes the recurring transaction and creates what is due, or says everything that is wrong with the input. The
    /// caller holds the lock and saves only if there are no errors.
    /// </summary>
    /// <param name="db">Has to track the recurring transaction.</param>
    /// <param name="recurring">The recurring transaction as it is now.</param>
    /// <param name="request">What the User entered.</param>
    /// <param name="accountError">What is wrong with the Account, if anything.</param>
    /// <param name="now">The current moment.</param>
    public static IReadOnlyList<InputError> Change(
        this KontorfishDbContext db,
        RecurringTransaction recurring,
        EditRecurringTransactionRequest request,
        InputError? accountError,
        DateTimeOffset now)
    {
        var shownNextDate = request.ShownNextDate ?? recurring.NextDate;
        // What was due before the edit gets the values from before it, no matter whether the worker was on time.
        db.CreateDue(recurring, now);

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
            ChangeNextDate(recurring, request.NextDate, shownNextDate, today),
        ];
        InputError[] errors = [.. found.OfType<InputError>()];
        if (errors.Length > 0)
        {
            return errors;
        }

        recurring.AccountId = request.AccountId;
        recurring.Amount = request.Amount!.Value;
        recurring.Title = texts.Title;
        recurring.Payee = texts.Payee;
        recurring.Description = texts.Description;
        db.CreateDue(recurring, now);
        return [];
    }

    private static InputError? ChangeNextDate(RecurringTransaction recurring, DateOnly? next, DateOnly shown, DateOnly today)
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
            recurring.ContinueFrom(date);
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

    private static InputError BeforeToday(DateOnly today) => new(
        NextDateField,
        "nextDate.beforeToday",
        new Dictionary<string, object> { ["min"] = today },
        string.Create(CultureInfo.InvariantCulture, $"The next date can't be before {today:yyyy-MM-dd}."));
}
