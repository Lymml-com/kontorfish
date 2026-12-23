using System.Text.Json.Serialization;
using Kontorfish.Api.Common.Accounts;

namespace Kontorfish.Api.Features.Transactions.EditTransaction;

/// <summary>Replaces everything that a User can change, so what is left out is removed.</summary>
/// <param name="AccountId">
/// The Account it belongs to from now on: the same as before, or another one in the same Workspace with the same currency.
/// </param>
/// <param name="Amount">In the minor unit of the Account's currency, negative for an expense.</param>
/// <param name="Date">The calendar day it counts for.</param>
/// <param name="Title">What the User recognises it by.</param>
/// <param name="Payee">Who was paid or who paid.</param>
/// <param name="Description">Anything else the User wants to remember.</param>
/// <param name="TimeZone">
/// IANA name of the User's time zone, such as <c>Europe/Berlin</c>. It only decides which day is today; the transaction
/// keeps the time zone it was recorded with.
/// </param>
public sealed record EditTransactionRequest(
    Guid AccountId,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long? Amount,
    DateOnly? Date,
    string? Title,
    string TimeZone,
    string? Payee = null,
    string? Description = null) : ITransactionInput;
