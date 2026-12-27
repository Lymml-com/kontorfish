using System.Text.Json.Serialization;
using Kontorfish.Api.Common.Accounts;

namespace Kontorfish.Api.Features.Transactions.EditTransaction;

/// <summary>
/// Replaces everything that a User can change, so what is left out is removed. For one side of a transfer, the amount also
/// changes the other side, which always has the opposite one, and <paramref name="OtherAccountId"/> moves or deletes it.
/// Everything else belongs to this side alone, except when an expense or income becomes a transfer: the other side then starts
/// with the same date, title and description.
/// </summary>
/// <param name="AccountId">
/// The Account it belongs to from now on: the same as before, or another one in the same Workspace with the same currency.
/// The two sides of a transfer can't be in the same one.
/// </param>
/// <param name="Version">
/// The version that was read before editing. If the transaction has changed since, the API answers 409 and saves nothing.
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
/// <param name="AcceptBeforeStart">
/// Whether the User has accepted that it is dated before the starting balance of its Account, which may already include it,
/// or that the other side of a transfer is in the Account it moves to. Without it, the API answers <c>date.beforeStart</c> and saves nothing.
/// </param>
/// <param name="OtherVersion">
/// The <c>otherVersion</c> that was read with it if it is one side of a transfer. If the other side has changed since, the API
/// answers 409, too.
/// </param>
/// <param name="OtherAccountId">
/// Another Account in the same Workspace with the same currency, instead of a payee. For one side of a transfer, it is the other
/// side's Account from now on: another one than before moves the other side there with its date, title and description, and
/// without it, the other side is deleted, and what remains is an ordinary expense or income. It turns an expense or income into
/// a transfer: the API adds the other side there.
/// </param>
/// <param name="AcceptOtherSideDeletion">
/// Whether the User has accepted that leaving out <paramref name="OtherAccountId"/> deletes the other side of a transfer.
/// Without it, the API answers <c>transfer.deletesOtherSide</c> and saves nothing.
/// </param>
public sealed record EditTransactionRequest(
    Guid AccountId,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] uint Version,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long? Amount,
    DateOnly? Date,
    string? Title,
    string TimeZone,
    string? Payee = null,
    string? Description = null,
    bool AcceptBeforeStart = false,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] uint? OtherVersion = null,
    Guid? OtherAccountId = null,
    bool AcceptOtherSideDeletion = false) : ITransactionInput;
