using System.Diagnostics.CodeAnalysis;
using System.Text.Json.Serialization;

namespace Kontorfish.Api.Features.Transactions.GetTransaction;

/// <param name="Id">The transaction's ID.</param>
/// <param name="Account">The Account it belongs to.</param>
/// <param name="Amount">In the minor unit of the Account's currency, negative for an expense.</param>
/// <param name="Date">The calendar day it counts for.</param>
/// <param name="Title">What the User recognises it by.</param>
/// <param name="Payee">Who was paid or who paid, if the User has entered it.</param>
/// <param name="Description">Anything else the User wanted to remember.</param>
[ExcludeFromCodeCoverage(Justification = "Only what the query returns.")]
public sealed record GetTransactionResponse(
    Guid Id,
    GetTransactionAccount Account,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long Amount,
    DateOnly Date,
    string Title,
    string? Payee,
    string? Description);

/// <param name="Id">The Account's ID.</param>
/// <param name="Name">The Account's name.</param>
/// <param name="Currency">ISO 4217 code.</param>
[ExcludeFromCodeCoverage(Justification = "Only what the query returns.")]
public sealed record GetTransactionAccount(Guid Id, string Name, string Currency);
