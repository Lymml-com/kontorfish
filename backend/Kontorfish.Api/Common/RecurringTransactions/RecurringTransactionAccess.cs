using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;

namespace Kontorfish.Api.Common.RecurringTransactions;

public static class RecurringTransactionAccess
{
    /// <summary>The recurring transactions in every Workspace the User is a member of.</summary>
    public static IQueryable<RecurringTransaction> RecurringTransactionsOf(this KontorfishDbContext db, Guid userId)
    {
        var accounts = db.AccountsOf(userId);
        return db.RecurringTransactions.Where(recurring => accounts.Any(account => account.Id == recurring.AccountId));
    }
}
