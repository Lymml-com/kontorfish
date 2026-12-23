using System.Diagnostics.CodeAnalysis;
using Kontorfish.Api.Common.Errors;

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

    /// <summary>How far after today a transaction can be. Like <see cref="DatedInput.MinDate"/>, it catches typos in the year.</summary>
    public const int MaxYearsAhead = 10;

    /// <summary>Reads the input, or says everything that is wrong with it.</summary>
    public static bool TryRead(
        this ITransactionInput input,
        string currency,
        DateTimeOffset now,
        [NotNullWhen(true)] out TransactionDetails? details,
        out IReadOnlyList<InputError> errors)
    {
        var title = input.Title?.Trim();
        var payee = input.Payee?.Trim();
        return DatedInput.TryRead(
            input.Amount,
            input.Date,
            input.TimeZone,
            currency,
            now,
            latestDay: today => today.AddYears(MaxYearsAhead),
            [
                string.IsNullOrEmpty(title)
                    ? new InputError("#/title", "title.missing", "The title is missing.")
                    : CheckLength(title, "title", MaxTitleLength),
                CheckLength(payee, "payee", MaxPayeeLength),
                CheckLength(input.Description, "description", MaxDescriptionLength),
            ],
            (amount, date) => new TransactionDetails(
                amount,
                date,
                title!,
                string.IsNullOrEmpty(payee) ? null : payee,
                string.IsNullOrWhiteSpace(input.Description) ? null : input.Description),
            out details,
            out errors);
    }

    private static InputError? CheckLength(string? text, string field, int max) => text?.Length > max
        ? new InputError(
            $"#/{field}",
            $"{field}.tooLong",
            new Dictionary<string, object> { ["max"] = max },
            $"The {field} can have at most {max} characters.")
        : null;
}
