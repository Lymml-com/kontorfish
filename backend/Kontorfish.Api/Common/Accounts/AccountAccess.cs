using System.Diagnostics.CodeAnalysis;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Workspaces;

namespace Kontorfish.Api.Common.Accounts;

[ExcludeFromCodeCoverage(Justification = "Only a query, which the integration tests run on PostgreSQL.")]
public static class AccountAccess
{
    /// <summary>The Accounts in every Workspace the User is a member of, to read or change one of them.</summary>
    public static IQueryable<Account> AccountsOf(this KontorfishDbContext db, Guid userId)
    {
        var workspaces = db.WorkspacesOf(userId);
        return db.Accounts.Where(account => workspaces.Any(workspace => workspace.Id == account.WorkspaceId));
    }

    /// <summary>
    /// The transactions of one type in these Accounts. An opening transaction has rules of its own, so that a request for
    /// an expense or income must not reach it, nor the other way around.
    /// </summary>
    public static IQueryable<Transaction> TransactionsOf(this KontorfishDbContext db, Guid userId, TransactionType type)
    {
        var accounts = db.AccountsOf(userId);
        return db.Transactions.Where(transaction =>
            transaction.Type == type && accounts.Any(account => account.Id == transaction.AccountId));
    }
}
