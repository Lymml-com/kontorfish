using System.Diagnostics.CodeAnalysis;
using Kontorfish.Api.Common.Errors;
using Kontorfish.Api.Common.TimeZones;

namespace Kontorfish.Api.Common.Accounts;

/// <summary>What a User enters for the starting balance of an existing Account.</summary>
public interface IStartingBalanceInput
{
    /// <summary>In the minor unit of the Account's currency, negative for debt.</summary>
    long? Amount { get; }

    [SuppressMessage("Naming", "CA1716:Identifiers should not match keywords", Justification = "Only C# uses this interface.")]
    DateOnly? Date { get; }

    /// <summary>IANA name of the User's time zone, which decides which day is today.</summary>
    string TimeZone { get; }
}

/// <summary>Input that follows the rules.</summary>
public sealed record StartingBalanceDetails(long Amount, DateOnly Date);

/// <summary>The rules for a starting balance that has a date of its own. Unlike an expense or income, it is never upcoming.</summary>
public static class StartingBalanceInput
{
    /// <summary>Reads the input, or says everything that is wrong with it.</summary>
    public static bool TryRead(
        this IStartingBalanceInput input,
        string currency,
        DateTimeOffset now,
        [NotNullWhen(true)] out StartingBalanceDetails? details,
        out IReadOnlyList<InputError> errors)
    {
        var timeZoneKnown = TimeZoneName.TryFind(input.TimeZone, "#/timeZone", out var timeZone, out var timeZoneError);
        InputError?[] found =
        [
            TransactionInput.CheckAmount(input.Amount, currency),
            TransactionInput.CheckDate(input.Date, timeZoneKnown ? timeZone!.DayAt(now) : null),
            timeZoneError,
        ];
        errors = [.. found.OfType<InputError>()];
        details = errors.Count > 0 ? null : new StartingBalanceDetails(input.Amount!.Value, input.Date!.Value);
        return details is not null;
    }
}
