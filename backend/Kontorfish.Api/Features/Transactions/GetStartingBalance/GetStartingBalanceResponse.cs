using System.Text.Json.Serialization;

namespace Kontorfish.Api.Features.Transactions.GetStartingBalance;

/// <param name="Account">The Account it belongs to.</param>
/// <param name="Amount">In the minor unit of the Account's currency, negative for debt.</param>
/// <param name="Date">The calendar day at whose start the Account held this amount.</param>
/// <param name="Version">To send along when editing or deleting it, which fails if it has changed since.</param>
public sealed record GetStartingBalanceResponse(
    GetStartingBalanceAccount Account,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long Amount,
    DateOnly Date,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] uint Version);

/// <param name="Id">The Account's ID.</param>
/// <param name="Name">The Account's name.</param>
/// <param name="Currency">ISO 4217 code.</param>
public sealed record GetStartingBalanceAccount(Guid Id, string Name, string Currency);
