using System.Text.Json.Serialization;
using Kontorfish.Api.Common.Accounts;

namespace Kontorfish.Api.Features.Accounts.EditAccount;

/// <param name="Name">The new name.</param>
/// <param name="Type">The new label.</param>
/// <param name="Version">
/// The version that was read before editing. If the Account has changed since, the API answers 409 and saves nothing.
/// </param>
// Without JsonRequired, a missing type would become the first one, and a missing version 0.
public sealed record EditAccountRequest(
    string Name,
    [property: JsonRequired] AccountType Type,
    [property: JsonRequired, JsonNumberHandling(JsonNumberHandling.Strict)] uint Version);
