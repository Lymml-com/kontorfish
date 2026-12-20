using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Workspaces;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Accounts.GetAccount;

public sealed class GetAccountHandler(KontorfishDbContext db)
{
    /// <summary>Returns <c>null</c> if the Account doesn't exist or the User can't reach its Workspace.</summary>
    public Task<GetAccountResponse?> HandleAsync(Guid userId, Guid accountId, CancellationToken cancellationToken)
    {
        var workspaces = db.WorkspacesOf(userId);
        return db.Accounts
            .Where(account => account.Id == accountId && workspaces.Any(workspace => workspace.Id == account.WorkspaceId))
            .Select(account => new GetAccountResponse(account.Id, account.Name, account.Type, account.Currency))
            .SingleOrDefaultAsync(cancellationToken);
    }
}
