using Kontorfish.Api.Common.Errors;

namespace Kontorfish.Api.Common.Accounts;

/// <summary>
/// The rules for the Account that a User picks instead of a payee, which makes a transaction one side of a transfer (ADR
/// 0017). The request has to call the field <c>otherAccountId</c>.
/// </summary>
public static class OtherAccountInput
{
    private const string Field = "#/otherAccountId";

    /// <param name="accountId">The Account of the transaction itself.</param>
    /// <param name="from">What decides whether money can be moved from or to it.</param>
    /// <param name="otherAccountId">The Account that was picked.</param>
    /// <param name="to">The same for the picked one, or <c>null</c> if the User can't reach it or it doesn't exist.</param>
    /// <param name="payee">What was sent as the payee. Nothing or blank is fine.</param>
    /// <returns>Everything that is wrong with it.</returns>
    public static IEnumerable<InputError> Check(
        Guid accountId, AccountScope from, Guid otherAccountId, AccountScope? to, string? payee)
    {
        if (CheckAccount(accountId, from, otherAccountId, to) is { } error)
        {
            yield return error;
        }

        if (CheckPayee(payee) is { } payeeError)
        {
            yield return payeeError;
        }
    }

    /// <param name="payee">What was sent as the payee of one side of a transfer. Nothing or blank is fine.</param>
    public static InputError? CheckPayee(string? payee) =>
        string.IsNullOrWhiteSpace(payee)
            ? null
            : new InputError("#/payee", "payee.withOtherAccount", "A transaction has either a payee or another Account, not both.");

    private static InputError? CheckAccount(Guid accountId, AccountScope from, Guid otherAccountId, AccountScope? to)
    {
        if (otherAccountId == accountId)
        {
            return new InputError(Field, "otherAccount.same", "The other Account is the transaction's own.");
        }

        if (to is null)
        {
            return new InputError(Field, "otherAccount.unknown", "There is no such Account.");
        }

        if (to.WorkspaceId != from.WorkspaceId)
        {
            return new InputError(Field, "otherAccount.otherWorkspace", "The other Account is in another Workspace.");
        }

        return to.Currency != from.Currency
            ? new InputError(Field, "otherAccount.otherCurrency", "The other Account has another currency.")
            : null;
    }
}
