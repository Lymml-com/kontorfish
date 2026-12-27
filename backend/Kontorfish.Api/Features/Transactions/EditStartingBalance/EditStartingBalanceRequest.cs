using System.Text.Json.Serialization;
using Kontorfish.Api.Common.Accounts;

namespace Kontorfish.Api.Features.Transactions.EditStartingBalance;

/// <param name="Version">
/// The version that was read before editing. If the starting balance has changed since, the API answers 409 and saves nothing.
/// </param>
/// <param name="Amount">In the minor unit of the Account's currency, negative for debt.</param>
/// <param name="Date">The calendar day at whose start the Account held this amount.</param>
/// <param name="TimeZone">
/// IANA name of the User's time zone, such as <c>Europe/Berlin</c>. It only decides which day is today; the starting
/// balance keeps the time zone it was recorded with.
/// </param>
/// <param name="AcceptBeforeStart">
/// Whether the User has accepted that transactions end up before it, which it may already include. Without it, the API
/// answers <c>date.beforeStart</c> and saves nothing.
/// </param>
// Without JsonRequired, a missing version would become 0.
public sealed record EditStartingBalanceRequest(
    [property: JsonRequired, JsonNumberHandling(JsonNumberHandling.Strict)] uint Version,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long? Amount,
    DateOnly? Date,
    string TimeZone,
    bool AcceptBeforeStart = false) : IStartingBalanceInput;
