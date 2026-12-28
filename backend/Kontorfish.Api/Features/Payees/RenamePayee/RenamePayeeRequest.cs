using System.Text.Json.Serialization;

namespace Kontorfish.Api.Features.Payees.RenamePayee;

/// <param name="Name">The new name.</param>
/// <param name="Version">
/// The version that was read before renaming. If the payee has changed since, the API answers 409 and saves nothing.
/// </param>
// Without JsonRequired, a missing version would be 0.
public sealed record RenamePayeeRequest(
    string Name,
    [property: JsonRequired, JsonNumberHandling(JsonNumberHandling.Strict)] uint Version);
