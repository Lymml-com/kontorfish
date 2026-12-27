using System.Text.Json.Serialization;
using Kontorfish.Api.Common.Accounts;

namespace Kontorfish.Api.Features.Transactions.CreateTransaction;

/// <param name="Amount">In the minor unit of the Account's currency, negative for an expense.</param>
/// <param name="Date">The calendar day it counts for.</param>
/// <param name="Title">What the User recognises it by.</param>
/// <param name="Payee">Who was paid or who paid.</param>
/// <param name="Description">Anything else the User wants to remember.</param>
/// <param name="TimeZone">IANA name of the User's time zone, such as <c>Europe/Berlin</c>. It decides which day is today.</param>
/// <param name="AcceptBeforeStart">
/// Whether the User has accepted that it is dated before the starting balance of its Account, or of the other Account, which
/// may already include it. Without it, the API answers <c>date.beforeStart</c> and saves nothing.
/// </param>
/// <param name="OtherAccountId">
/// Instead of a payee, another Account in the same Workspace with the same currency. The transaction then becomes one side
/// of a transfer, and the other side is added to that Account with the opposite amount and the same date and texts.
/// </param>
public sealed record CreateTransactionRequest(
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long? Amount,
    DateOnly? Date,
    string? Title,
    string TimeZone,
    string? Payee = null,
    string? Description = null,
    bool AcceptBeforeStart = false,
    Guid? OtherAccountId = null) : ITransactionInput;
