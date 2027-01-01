using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.RecurringTransactions;

namespace Kontorfish.Api.Common.Accounts;

/// <summary>
/// The only place that decides what the unknown payee stands for (ADR 0022): expenses, income and the recurring ones that
/// name no payee. Transfers and opening transactions can't have one. Whether the User can reach the Workspace has to be
/// checked before.
/// </summary>
public static class UnknownPayee
{
    public static IQueryable<Transaction> TransactionsOfUnknownPayeeIn(this KontorfishDbContext db, Guid workspaceId) =>
        db.Transactions.Where(transaction => transaction.PayeeId == null
            && transaction.OtherSideId == null
            && transaction.Type == TransactionType.Ordinary
            && db.Accounts.Any(account => account.Id == transaction.AccountId && account.WorkspaceId == workspaceId));

    public static IQueryable<RecurringTransaction> RecurringTransactionsOfUnknownPayeeIn(
        this KontorfishDbContext db, Guid workspaceId) =>
        db.RecurringTransactions.Where(recurring => recurring.PayeeId == null
            && recurring.OtherAccountId == null
            && db.Accounts.Any(account => account.Id == recurring.AccountId && account.WorkspaceId == workspaceId));
}
