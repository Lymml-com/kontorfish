using System.Diagnostics.CodeAnalysis;
using System.Text.Json.Serialization;
using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Errors;

namespace Kontorfish.Api.Features.Accounts.CreateAccount;

/// <param name="Amount">In the minor unit of the Account's currency, negative for debt.</param>
/// <param name="TimeZone">IANA name of the User's time zone, such as <c>Europe/Berlin</c>. It decides which day it is.</param>
public sealed record StartingBalance(
    [property: JsonRequired, JsonNumberHandling(JsonNumberHandling.Strict)] long Amount,
    [property: JsonRequired] string TimeZone)
{
    /// <summary>Creates the opening transaction, or says everything that is wrong with the starting balance.</summary>
    public bool TryCreateOpening(
        DateTimeOffset now, string currency, [NotNullWhen(true)] out Transaction? opening, out IReadOnlyList<InputError> errors)
    {
        opening = null;
        var found = new List<InputError>();
        errors = found;
        if (Amount is < -Transaction.MaxAmount or > Transaction.MaxAmount)
        {
            found.Add(new InputError(
                "#/startingBalance/amount",
                "startingBalance.tooLarge",
                new Dictionary<string, object> { ["max"] = Transaction.MaxAmount, ["currency"] = currency },
                $"The starting balance can be at most {Transaction.MaxAmount} in the currency's minor unit, positive or negative."));
        }

        if (!TryFindTimeZone(out var timeZone))
        {
            found.Add(new InputError(
                "#/startingBalance/timeZone", "timeZone.unknown", "The time zone isn't a known IANA name, such as Europe/Berlin."));
        }

        if (timeZone is null || found.Count > 0)
        {
            return false;
        }

        opening = new Transaction
        {
            Type = TransactionType.Opening,
            Date = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, timeZone).DateTime),
            Amount = Amount,
            Currency = currency,
            CreatedAt = now.ToUniversalTime(),
            TimeZone = TimeZone,
        };
        return true;
    }

    private bool TryFindTimeZone([NotNullWhen(true)] out TimeZoneInfo? timeZone)
    {
        timeZone = null;
        return !string.IsNullOrEmpty(TimeZone)
            && TimeZoneInfo.TryFindSystemTimeZoneById(TimeZone, out timeZone)
            && timeZone.HasIanaId;
    }
}
