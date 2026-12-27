using System.Diagnostics.CodeAnalysis;
using System.Globalization;
using Kontorfish.Api.Common.Errors;
using Kontorfish.Api.Common.TimeZones;

namespace Kontorfish.Api.Common.Accounts;

/// <summary>
/// What every input for a transaction shares: an amount, a day, and the User's time zone, which decides which day is today.
/// Each kind of input adds the latest day it allows and rules of its own.
/// </summary>
public static class DatedInput
{
    public const string AmountField = "#/amount";
    public const string DateField = "#/date";
    public const string TimeZoneField = "#/timeZone";

    /// <summary>Catches typos in the year, such as 0226.</summary>
    public static readonly DateOnly MinDate = new(1900, 1, 1);

    /// <summary>Reads the input, or says everything that is wrong with it.</summary>
    /// <param name="latestDay">The latest day allowed, given the day it is today for the User.</param>
    /// <param name="otherErrors">What the kind of input's own rules found.</param>
    /// <param name="read">Makes the details once no rule has found anything.</param>
    internal static bool TryRead<TDetails>(
        long? amount,
        DateOnly? date,
        string timeZoneName,
        string currency,
        DateTimeOffset now,
        Func<DateOnly, DateOnly> latestDay,
        IEnumerable<InputError?> otherErrors,
        Func<long, DateOnly, TDetails> read,
        [NotNullWhen(true)] out TDetails? details,
        out IReadOnlyList<InputError> errors)
        where TDetails : class
    {
        var timeZoneKnown = TimeZoneName.TryFind(timeZoneName, TimeZoneField, out var timeZone, out var timeZoneError);
        InputError?[] found =
        [
            CheckAmount(amount, currency),
            // Without a time zone, nobody knows which day is today.
            CheckDate(date, timeZoneKnown ? latestDay(timeZone!.DayAt(now)) : null),
            .. otherErrors,
            timeZoneError,
        ];
        errors = [.. found.OfType<InputError>()];
        details = errors.Count > 0 ? null : read(amount!.Value, date!.Value);
        return details is not null;
    }

    /// <summary>Also for a recurring transaction, whose amount follows the same rules.</summary>
    internal static InputError? CheckAmount(long? amount, string currency) => amount switch
    {
        null => new InputError(AmountField, "amount.missing", "The amount is missing."),
        0 => new InputError(AmountField, "amount.zero", "The amount can't be 0."),
        < -Transaction.MaxAmount or > Transaction.MaxAmount => new InputError(
            AmountField,
            "amount.tooLarge",
            new Dictionary<string, object> { ["max"] = Transaction.MaxAmount, ["currency"] = currency },
            $"The amount can be at most {Transaction.MaxAmount} in the currency's minor unit, positive or negative."),
        _ => null,
    };

    /// <param name="max">The latest day allowed, or <c>null</c> if it isn't known.</param>
    private static InputError? CheckDate(DateOnly? date, DateOnly? max)
    {
        if (date is null)
        {
            return new InputError(DateField, "date.missing", "The date is missing.");
        }

        if (date < MinDate)
        {
            return new InputError(
                DateField,
                "date.tooEarly",
                new Dictionary<string, object> { ["min"] = MinDate },
                string.Create(CultureInfo.InvariantCulture, $"The date can't be before {MinDate:yyyy-MM-dd}."));
        }

        return date > max
            ? new InputError(
                DateField,
                "date.tooLate",
                new Dictionary<string, object> { ["max"] = max },
                string.Create(CultureInfo.InvariantCulture, $"The date can't be after {max:yyyy-MM-dd}."))
            : null;
    }
}
