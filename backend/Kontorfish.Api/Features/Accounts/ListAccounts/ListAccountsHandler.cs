using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.TimeZones;
using Kontorfish.Api.Common.Workspaces;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Accounts.ListAccounts;

public sealed class ListAccountsHandler(KontorfishDbContext db, TimeProvider time)
{
    /// <summary>Returns <c>null</c> if the User can't reach the Workspace.</summary>
    public async Task<ListAccountsResponse?> HandleAsync(
        Guid userId, Guid? workspaceId, string? timeZone, CancellationToken cancellationToken)
    {
        if (await db.FindWorkspaceAsync(userId, workspaceId, cancellationToken) is not { } foundWorkspaceId)
        {
            return null;
        }

        var today = TimeZoneName.FindOrUtc(timeZone).DayAt(time.GetUtcNow());
        var accounts = await db.Accounts
            .Where(account => account.WorkspaceId == foundWorkspaceId)
            .WithBalances(today)
            .Select(found => new ListedAccount(
                found.Account.Id,
                found.Account.Name,
                found.Account.Type,
                found.Account.Currency,
                found.Balance,
                found.ProjectedBalance))
            .ToListAsync(cancellationToken);
        // Not in SQL, where the order would depend on the collation of the self-hoster's database.
        return new ListAccountsResponse(
            [.. accounts.OrderBy(account => account.Name, StringComparer.InvariantCultureIgnoreCase).ThenBy(account => account.Id)]);
    }
}
