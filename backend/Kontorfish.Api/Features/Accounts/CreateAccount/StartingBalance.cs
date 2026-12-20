using System.Diagnostics.CodeAnalysis;
using System.Text.Json.Serialization;
using Kontorfish.Api.Common.Accounts;

namespace Kontorfish.Api.Features.Accounts.CreateAccount;

/// <param name="Amount">In the minor unit of the Account's currency, negative for debt.</param>
/// <param name="TimeZone">IANA name of the User's time zone, such as <c>Europe/Berlin</c>. It decides which day it is.</param>
public sealed record StartingBalance(
    [property: JsonRequired, JsonNumberHandling(JsonNumberHandling.Strict)] long Amount,
    [property: JsonRequired] string TimeZone)
{
    /// <summary>Creates the opening transaction, or says why the starting balance is rejected.</summary>
    public bool TryCreateOpening(
        DateTimeOffset now, string currency, [NotNullWhen(true)] out Transaction? opening, [NotNullWhen(false)] out string? error)
    {
        opening = null;
        error = null;
        if (Amount is < -Transaction.MaxAmount or > Transaction.MaxAmount)
        {
            error = "The starting balance is too large.";
            return false;
        }

        if (!TryFindTimeZone(out var timeZone))
        {
            error = "Kontorfish doesn't know your device's time zone. Check its date and time settings.";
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
