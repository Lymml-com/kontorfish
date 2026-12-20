using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Workspaces;

namespace Kontorfish.Api.Common.Accounts;

public static class AccountAccess
{
    /// <summary>The Accounts in every Workspace the User is a member of, to read or change one of them.</summary>
    public static IQueryable<Account> AccountsOf(this KontorfishDbContext db, Guid userId)
    {
        var workspaces = db.WorkspacesOf(userId);
        return db.Accounts.Where(account => workspaces.Any(workspace => workspace.Id == account.WorkspaceId));
    }
}
