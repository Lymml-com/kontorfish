using System.Text.Json.Serialization;

namespace Kontorfish.Api.Features.Payees.GetPayee;

/// <param name="Id">The payee's ID.</param>
/// <param name="Name">The payee's name, unique in the Workspace.</param>
/// <param name="Version">To send along when renaming or merging it, which fails if it has changed since.</param>
public sealed record GetPayeeResponse(
    Guid Id,
    string Name,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] uint Version);
