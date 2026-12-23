using System.Text.Json.Serialization;
using Kontorfish.Api.Common.Accounts;

namespace Kontorfish.Api.Features.Transactions.AddStartingBalance;

/// <param name="Amount">In the minor unit of the Account's currency, negative for debt.</param>
/// <param name="Date">The calendar day at whose start the Account held this amount.</param>
/// <param name="TimeZone">IANA name of the User's time zone, such as <c>Europe/Berlin</c>. It decides which day is today.</param>
public sealed record AddStartingBalanceRequest(
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long? Amount, DateOnly? Date, string TimeZone) : IStartingBalanceInput;
