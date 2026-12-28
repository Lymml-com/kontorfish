using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Workspaces;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Payees.ListPayeesWithMentions;

public sealed class ListPayeesWithMentionsHandler(KontorfishDbContext db)
{
    /// <summary>Returns <c>null</c> if the User can't reach the Workspace.</summary>
    public async Task<ListPayeesWithMentionsResponse?> HandleAsync(
        Guid userId, Guid? workspaceId, CancellationToken cancellationToken)
    {
        if (await db.FindWorkspaceAsync(userId, workspaceId, cancellationToken) is not { } foundWorkspaceId)
        {
            return null;
        }

        return new ListPayeesWithMentionsResponse(await db.Payees
            .Where(payee => payee.WorkspaceId == foundWorkspaceId)
            .Select(payee => new PayeeWithMentions(
                payee.Id,
                payee.Name,
                db.Transactions.Count(transaction => transaction.PayeeId == payee.Id),
                db.RecurringTransactions.Count(recurring => recurring.PayeeId == payee.Id),
                payee.Version))
            .ToListAsync(cancellationToken));
    }
}
