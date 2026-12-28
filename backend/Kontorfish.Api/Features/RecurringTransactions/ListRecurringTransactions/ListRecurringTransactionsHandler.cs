using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Workspaces;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.RecurringTransactions.ListRecurringTransactions;

public sealed class ListRecurringTransactionsHandler(KontorfishDbContext db)
{
    /// <summary>Returns <c>null</c> if the User can't reach the Workspace.</summary>
    public async Task<ListRecurringTransactionsResponse?> HandleAsync(
        Guid userId, Guid? workspaceId, CancellationToken cancellationToken)
    {
        if (await db.FindWorkspaceAsync(userId, workspaceId, cancellationToken) is not { } foundWorkspaceId)
        {
            return null;
        }

        var found = await db.RecurringTransactions
            .AsNoTracking()
            .Join(
                db.Accounts.Where(account => account.WorkspaceId == foundWorkspaceId),
                recurring => recurring.AccountId,
                account => account.Id,
                (recurring, account) => new
                {
                    Recurring = recurring,
                    account.Name,
                    Payee = recurring.Payee == null ? null : recurring.Payee.Name,
                    OtherAccount = db.Accounts
                        .Where(other => other.Id == recurring.OtherAccountId)
                        .Select(other => new OtherAccount(other.Id, other.Name))
                        .SingleOrDefault(),
                })
            .ToListAsync(cancellationToken);
        // Not in SQL, where the order of the titles would depend on the collation of the self-hoster's database.
        var active = found.Where(item => !item.Recurring.IsEnded).OrderBy(item => item.Recurring.NextDate);
        var ended = found.Where(item => item.Recurring.IsEnded).OrderByDescending(item => item.Recurring.EndDate);
        return new ListRecurringTransactionsResponse(
        [
            .. new[] { active, ended }
                .SelectMany(section => section
                    .ThenBy(item => item.Recurring.Title, StringComparer.InvariantCultureIgnoreCase)
                    .ThenBy(item => item.Recurring.Id))
                .Select(item => new ListedRecurringTransaction(
                    item.Recurring.Id,
                    new RecurringTransactionAccount(item.Recurring.AccountId, item.Name, item.Recurring.Currency),
                    item.Recurring.Amount,
                    item.Recurring.Title,
                    item.Payee,
                    item.OtherAccount,
                    item.Recurring.IntervalCount,
                    item.Recurring.IntervalUnit,
                    item.Recurring.NextDate,
                    item.Recurring.EndDate,
                    item.Recurring.IsEnded)),
        ]);
    }
}
