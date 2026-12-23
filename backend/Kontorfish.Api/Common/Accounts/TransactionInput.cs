using System.Diagnostics.CodeAnalysis;
using System.Globalization;
using Kontorfish.Api.Common.Errors;
using Kontorfish.Api.Common.TimeZones;

namespace Kontorfish.Api.Common.Accounts;

/// <summary>What a User enters for an expense or income. A request with these fields gets the same rules as every other.</summary>
public interface ITransactionInput
{
    /// <summary>In the minor unit of the Account's currency, negative for an expense.</summary>
    long? Amount { get; }

    [SuppressMessage("Naming", "CA1716:Identifiers should not match keywords", Justification = "Only C# uses this interface.")]
    DateOnly? Date { get; }

    string? Title { get; }

    string? Payee { get; }

    string? Description { get; }

    /// <summary>IANA name of the User's time zone, which decides which day is today.</summary>
    string TimeZone { get; }
}

/// <summary>Input that follows the rules, with the title and payee trimmed and <c>null</c> for what was left blank.</summary>
public sealed record TransactionDetails(long Amount, DateOnly Date, string Title, string? Payee, string? Description);

/// <summary>The rules for an expense or income.</summary>
public static class TransactionInput
{
    public const int MaxTitleLength = 100;
    public const int MaxPayeeLength = 100;
    public const int MaxDescriptionLength = 5_000;

    /// <summary>How far after today a transaction can be. Like <see cref="MinDate"/>, it catches typos in the year.</summary>
    public const int MaxYearsAhead = 10;

    /// <summary>Catches typos in the year, such as 0226.</summary>
    public static readonly DateOnly MinDate = new(1900, 1, 1);

    /// <summary>Reads the input, or says everything that is wrong with it.</summary>
    public static bool TryRead(
        this ITransactionInput input,
        string currency,
        DateTimeOffset now,
        [NotNullWhen(true)] out TransactionDetails? details,
        out IReadOnlyList<InputError> errors)
    {
        var timeZoneKnown = TimeZoneName.TryFind(input.TimeZone, "#/timeZone", out var timeZone, out var timeZoneError);
        var title = input.Title?.Trim();
        var payee = input.Payee?.Trim();
        InputError?[] found =
        [
            CheckAmount(input.Amount, currency),
            // Without a time zone, nobody knows which day is today.
            CheckDate(input.Date, timeZoneKnown ? timeZone!.DayAt(now).AddYears(MaxYearsAhead) : null),
            string.IsNullOrEmpty(title)
                ? new InputError("#/title", "title.missing", "The title is missing.")
                : CheckLength(title, "title", MaxTitleLength),
            CheckLength(payee, "payee", MaxPayeeLength),
            CheckLength(input.Description, "description", MaxDescriptionLength),
            timeZoneError,
        ];
        errors = [.. found.OfType<InputError>()];
        details = errors.Count > 0
            ? null
            : new TransactionDetails(
                input.Amount!.Value,
                input.Date!.Value,
                title!,
                string.IsNullOrEmpty(payee) ? null : payee,
                string.IsNullOrWhiteSpace(input.Description) ? null : input.Description);
        return details is not null;
    }

    internal static InputError? CheckAmount(long? amount, string currency) => amount switch
    {
        null => new InputError("#/amount", "amount.missing", "The amount is missing."),
        0 => new InputError("#/amount", "amount.zero", "The amount can't be 0."),
        < -Transaction.MaxAmount or > Transaction.MaxAmount => new InputError(
            "#/amount",
            "amount.tooLarge",
            new Dictionary<string, object> { ["max"] = Transaction.MaxAmount, ["currency"] = currency },
            $"The amount can be at most {Transaction.MaxAmount} in the currency's minor unit, positive or negative."),
        _ => null,
    };

    /// <param name="max">The latest day allowed, or <c>null</c> if it isn't known.</param>
    internal static InputError? CheckDate(DateOnly? date, DateOnly? max)
    {
        if (date is null)
        {
            return new InputError("#/date", "date.missing", "The date is missing.");
        }

        if (date < MinDate)
        {
            return new InputError(
                "#/date",
                "date.tooEarly",
                new Dictionary<string, object> { ["min"] = MinDate },
                string.Create(CultureInfo.InvariantCulture, $"The date can't be before {MinDate:yyyy-MM-dd}."));
        }

        return date > max
            ? new InputError(
                "#/date",
                "date.tooLate",
                new Dictionary<string, object> { ["max"] = max },
                string.Create(CultureInfo.InvariantCulture, $"The date can't be after {max:yyyy-MM-dd}."))
            : null;
    }

    private static InputError? CheckLength(string? text, string field, int max) => text?.Length > max
        ? new InputError(
            $"#/{field}",
            $"{field}.tooLong",
            new Dictionary<string, object> { ["max"] = max },
            $"The {field} can have at most {max} characters.")
        : null;
}
