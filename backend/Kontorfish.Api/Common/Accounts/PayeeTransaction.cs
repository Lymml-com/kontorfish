using System.Text.Json.Serialization;

namespace Kontorfish.Api.Common.Accounts;

/// <param name="Id">The transaction's ID.</param>
/// <param name="Date">The calendar day it counts for.</param>
/// <param name="Amount">In the minor unit of the Account's currency, negative for an expense.</param>
/// <param name="Title">What the User recognises it by.</param>
/// <param name="Account">The Account it belongs to.</param>
/// <param name="RecurringTransactionId">The recurring transaction that created it, or <c>null</c> if there is none.</param>
public sealed record PayeeTransaction(
    Guid Id,
    DateOnly Date,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long Amount,
    string? Title,
    AccountOfTransaction Account,
    Guid? RecurringTransactionId)
{
    public static PayeeTransaction From(LoadedPayeeTransaction loaded) =>
        new(loaded.Id, loaded.Date, loaded.Amount, loaded.Title, loaded.Account, loaded.RecurringTransactionId);
}
