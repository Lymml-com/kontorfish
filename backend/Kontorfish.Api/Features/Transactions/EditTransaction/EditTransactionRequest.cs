using System.Text.Json.Serialization;
using Kontorfish.Api.Common.Accounts;

namespace Kontorfish.Api.Features.Transactions.EditTransaction;

/// <summary>
/// Replaces everything that a User can change, so what is left out is removed. For one side of a transfer, the amount also
/// changes the other side, which always has the opposite one. The date and texts belong to this side alone.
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
/// <param name="PayeeId">
/// Who was paid or who paid, as the ID of an existing payee. At most one of <c>payeeId</c>, <c>payeeName</c> and
/// <c>otherAccountId</c> can be given; without any, there is no payee.
/// </param>
/// <param name="PayeeName">
/// The same as a name. The API uses the payee that has this name, ignoring case and surrounding spaces, or creates it. It never
/// means an Account.
/// </param>
/// <param name="Description">Anything else the User wants to remember.</param>
/// <param name="TimeZone">
/// IANA name of the User's time zone, such as <c>Europe/Berlin</c>. It only decides which day is today; the transaction
/// keeps the time zone it was recorded with.
/// </param>
/// <param name="AcceptBeforeStart">
/// Whether the User has accepted that a transaction is dated before the starting balance of its Account, which may already
/// include it. That is this one or, if <paramref name="OtherAccountId"/> adds or moves the other side of a transfer, that
/// side. Without it, the API answers <c>date.beforeStart</c> and saves nothing.
/// </param>
/// <param name="OtherVersion">
/// The <c>otherVersion</c> that was read with it if it is one side of a transfer. If the other side has changed since, the API
/// answers 409, too.
/// </param>
/// <param name="OtherAccountId">
/// Another Account in the same Workspace with the same currency, instead of a payee. It turns an expense or income into a
/// transfer: the API adds the other side there, with the same date, title and description. For one side of a transfer,
/// another Account than before moves the other side there, which keeps its own date, title and description. Without one, the
/// other side is deleted, and an ordinary expense or income remains.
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
    Guid? PayeeId = null,
    string? PayeeName = null,
    string? Description = null,
    bool AcceptBeforeStart = false,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] uint? OtherVersion = null,
    Guid? OtherAccountId = null,
    bool AcceptOtherSideDeletion = false) : ITransactionInput;
