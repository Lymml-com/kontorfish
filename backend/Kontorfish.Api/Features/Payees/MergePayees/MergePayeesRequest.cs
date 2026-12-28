using System.Text.Json.Serialization;

namespace Kontorfish.Api.Features.Payees.MergePayees;

/// <param name="KeptPayeeId">The payee that stays, with its name. Everything that names the other one names it afterwards.</param>
/// <param name="Version">
/// The version of the payee that disappears, as it was read before merging. If either payee has changed since, the API answers
/// 409 and saves nothing.
/// </param>
/// <param name="KeptVersion">The same for the payee that stays.</param>
// Without JsonRequired, a missing version would be 0.
public sealed record MergePayeesRequest(
    [property: JsonRequired] Guid KeptPayeeId,
    [property: JsonRequired, JsonNumberHandling(JsonNumberHandling.Strict)] uint Version,
    [property: JsonRequired, JsonNumberHandling(JsonNumberHandling.Strict)] uint KeptVersion);
