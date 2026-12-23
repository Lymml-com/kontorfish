using System.Text.Json.Serialization;
using Kontorfish.Api.Common.Accounts;

namespace Kontorfish.Api.Features.Transactions.EditStartingBalance;

/// <param name="Amount">In the minor unit of the Account's currency, negative for debt.</param>
/// <param name="Date">The calendar day at whose start the Account held this amount.</param>
/// <param name="TimeZone">
/// IANA name of the User's time zone, such as <c>Europe/Berlin</c>. It only decides which day is today; the starting
/// balance keeps the time zone it was recorded with.
/// </param>
public sealed record EditStartingBalanceRequest(
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long? Amount, DateOnly? Date, string TimeZone) : IStartingBalanceInput;
