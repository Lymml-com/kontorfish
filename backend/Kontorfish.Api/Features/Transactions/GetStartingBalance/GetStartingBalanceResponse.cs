using System.Diagnostics.CodeAnalysis;
using System.Text.Json.Serialization;

namespace Kontorfish.Api.Features.Transactions.GetStartingBalance;

/// <param name="Account">The Account it belongs to.</param>
/// <param name="Amount">In the minor unit of the Account's currency, negative for debt.</param>
/// <param name="Date">The calendar day at whose start the Account held this amount.</param>
[ExcludeFromCodeCoverage(Justification = "Only what the query returns.")]
public sealed record GetStartingBalanceResponse(
    GetStartingBalanceAccount Account, [property: JsonNumberHandling(JsonNumberHandling.Strict)] long Amount, DateOnly Date);

/// <param name="Id">The Account's ID.</param>
/// <param name="Name">The Account's name.</param>
/// <param name="Currency">ISO 4217 code.</param>
[ExcludeFromCodeCoverage(Justification = "Only what the query returns.")]
public sealed record GetStartingBalanceAccount(Guid Id, string Name, string Currency);
