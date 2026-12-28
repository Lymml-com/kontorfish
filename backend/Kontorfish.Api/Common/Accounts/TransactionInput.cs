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

    /// <summary>
    /// An existing payee. At most one of this, <see cref="PayeeName"/> and <see cref="OtherAccountId"/> can be given.
    /// </summary>
    Guid? PayeeId { get; }

    /// <summary>A payee that may be new.</summary>
    string? PayeeName { get; }

    /// <summary>Another Account instead of a payee, whose own rules are in <see cref="OtherAccountInput"/>.</summary>
    Guid? OtherAccountId { get; }

    string? Description { get; }

    /// <summary>IANA name of the User's time zone, which decides which day is today.</summary>
    string TimeZone { get; }
}

/// <summary>Input that follows the rules, with the title and the payee's name trimmed and <c>null</c> for what was left blank.</summary>
public sealed record TransactionDetails(long Amount, DateOnly Date, string Title, PayeeReference? Payee, string? Description);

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
        var texts = TransactionTexts.Read(input.Title, input.PayeeName, input.Description, out var textErrors);
        return DatedInput.TryRead(
            input.Amount,
            input.Date,
            input.TimeZone,
            currency,
            now,
            latestDay: today => today.AddYears(MaxYearsAhead),
            [.. textErrors, .. PayeeInput.CheckOnlyOne(input.PayeeId, input.PayeeName, input.OtherAccountId)],
            (amount, date) => new TransactionDetails(
                amount, date, texts.Title, PayeeReference.From(input.PayeeId, texts.Payee), texts.Description),
            out details,
            out errors);
    }
}
