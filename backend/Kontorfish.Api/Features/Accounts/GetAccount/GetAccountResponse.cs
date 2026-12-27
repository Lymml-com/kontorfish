using System.Text.Json.Serialization;
using Kontorfish.Api.Common.Accounts;

namespace Kontorfish.Api.Features.Accounts.GetAccount;

/// <param name="Id">The Account's ID.</param>
/// <param name="Name">The Account's name.</param>
/// <param name="Type">The label the User has chosen.</param>
/// <param name="Currency">ISO 4217 code.</param>
/// <param name="Version">To send along when editing it, which fails if it has changed since.</param>
public sealed record GetAccountResponse(
    Guid Id,
    string Name,
    AccountType Type,
    string Currency,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] uint Version);
