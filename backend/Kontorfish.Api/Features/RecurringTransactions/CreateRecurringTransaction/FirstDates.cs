using System.Globalization;
using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Errors;

namespace Kontorfish.Api.Features.RecurringTransactions.CreateRecurringTransaction;

/// <summary>The rules for the dates of a new recurring transaction.</summary>
public static class FirstDates
{
    /// <summary>Says everything that is wrong with the dates.</summary>
    /// <param name="first">The first day it is due.</param>
    /// <param name="end">The last day it can be due, if any.</param>
    /// <param name="today">The day it is for the User, or <c>null</c> if it isn't known.</param>
    public static IEnumerable<InputError> Check(DateOnly? first, DateOnly? end, DateOnly? today)
    {
        var latest = today?.AddYears(TransactionInput.MaxYearsAhead);
        if (first is null)
        {
            yield return new InputError("#/firstDate", "firstDate.missing", "The first date is missing.");
        }
        else if (first < today)
        {
            yield return new InputError(
                "#/firstDate",
                "firstDate.beforeToday",
                new Dictionary<string, object> { ["min"] = today },
                string.Create(CultureInfo.InvariantCulture, $"The first date can't be before {today:yyyy-MM-dd}."));
        }
        else if (first > latest)
        {
            yield return new InputError(
                "#/firstDate",
                "firstDate.tooLate",
                new Dictionary<string, object> { ["max"] = latest },
                string.Create(CultureInfo.InvariantCulture, $"The first date can't be after {latest:yyyy-MM-dd}."));
        }

        if (end < first)
        {
            yield return new InputError(
                "#/endDate", "endDate.beforeFirstDate", "The end date can't be before the first date.");
        }
    }
}
