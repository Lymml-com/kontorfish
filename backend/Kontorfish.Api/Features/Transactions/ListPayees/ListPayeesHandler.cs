using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Workspaces;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Transactions.ListPayees;

public sealed class ListPayeesHandler(KontorfishDbContext db)
{
    /// <summary>Returns <c>null</c> if the User can't reach the Workspace.</summary>
    public async Task<ListPayeesResponse?> HandleAsync(Guid userId, Guid? workspaceId, CancellationToken cancellationToken)
    {
        if (await db.FindWorkspaceAsync(userId, workspaceId, cancellationToken) is not { } foundWorkspaceId)
        {
            return null;
        }

        // A payee was last used when its latest transaction was entered, whatever the date of that transaction.
        // Those that only recurring transactions name have none and come last.
        return new ListPayeesResponse(await db.Payees
            .Where(payee => payee.WorkspaceId == foundWorkspaceId)
            .OrderByDescending(payee => db.Transactions
                .Where(transaction => transaction.PayeeId == payee.Id)
                .Max(transaction => (DateTimeOffset?)transaction.CreatedAt) ?? DateTimeOffset.UnixEpoch)
            .ThenBy(payee => payee.Id)
            .Select(payee => new NamedPayee(payee.Id, payee.Name))
            .ToListAsync(cancellationToken));
    }
}
