using Kontorfish.Api.Common.Errors;

namespace Kontorfish.Api.Common.Accounts;

/// <summary>What decides whether a transaction, or a recurring one, can be moved from one Account to another.</summary>
public sealed record AccountScope(Guid WorkspaceId, string Currency);

/// <summary>The rule for the Account of an existing transaction or recurring transaction.</summary>
public static class AccountChange
{
    /// <param name="from">The Account it belongs to.</param>
    /// <param name="to">The one it is saved with, or <c>null</c> if the User can't reach it or it doesn't exist.</param>
    /// <returns>Why it can't be saved with that Account, or <c>null</c> if it can.</returns>
    public static InputError? Check(AccountScope from, AccountScope? to)
    {
        if (to is null)
        {
            return new InputError("#/accountId", "account.unknown", "There is no such Account.");
        }

        if (to.WorkspaceId != from.WorkspaceId)
        {
            return new InputError("#/accountId", "account.otherWorkspace", "The Account is in another Workspace.");
        }

        return to.Currency != from.Currency
            ? new InputError("#/accountId", "account.otherCurrency", "The Account has another currency.")
            : null;
    }
}
