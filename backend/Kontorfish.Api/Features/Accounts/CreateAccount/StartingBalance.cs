using System.Text.Json.Serialization;
using Kontorfish.Api.Common.Accounts;

namespace Kontorfish.Api.Features.Accounts.CreateAccount;

/// <param name="Amount">In the minor unit of the Account's currency, negative for debt.</param>
/// <param name="Date">Today's date in the User's time zone.</param>
public sealed record StartingBalance(
    [property: JsonRequired, JsonNumberHandling(JsonNumberHandling.Strict)] long Amount,
    [property: JsonRequired] DateOnly Date)
{
    /// <summary>Says why the starting balance is rejected, or returns <c>null</c>.</summary>
    public string? FindError(DateTimeOffset now)
    {
        if (Amount is < -Transaction.MaxAmount or > Transaction.MaxAmount)
        {
            return "The starting balance is too large.";
        }

        // Somewhere on Earth it can already be tomorrow or still be yesterday.
        var today = DateOnly.FromDateTime(now.UtcDateTime);
        return Date < today.AddDays(-1) || Date > today.AddDays(1)
            ? "The starting balance must be dated today. Check the date on your device."
            : null;
    }
}
