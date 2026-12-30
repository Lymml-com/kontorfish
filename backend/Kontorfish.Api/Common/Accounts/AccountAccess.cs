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

    /// <summary>The transactions of every type in these Accounts, to read them. To change one, name its type.</summary>
    public static IQueryable<Transaction> TransactionsOf(this KontorfishDbContext db, Guid userId)
    {
        var accounts = db.AccountsOf(userId);
        return db.Transactions.Where(transaction => accounts.Any(account => account.Id == transaction.AccountId));
    }

    /// <summary>
    /// The transactions of one type in these Accounts. An opening transaction has rules of its own, so that a request to
    /// change an expense or income must not reach it, nor the other way around.
    /// </summary>
    public static IQueryable<Transaction> TransactionsOf(this KontorfishDbContext db, Guid userId, TransactionType type) =>
        db.TransactionsOf(userId).Where(transaction => transaction.Type == type);

    /// <summary>The payees in every Workspace the User is a member of, to read or change one of them.</summary>
    public static IQueryable<Payee> PayeesOf(this KontorfishDbContext db, Guid userId)
    {
        var workspaces = db.WorkspacesOf(userId);
        return db.Payees.Where(payee => workspaces.Any(workspace => workspace.Id == payee.WorkspaceId));
    }
}
