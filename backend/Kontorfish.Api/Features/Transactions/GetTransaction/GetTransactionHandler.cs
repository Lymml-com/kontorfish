using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.RecurringTransactions;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Transactions.GetTransaction;

public sealed class GetTransactionHandler(KontorfishDbContext db)
{
    /// <summary>Returns <c>null</c> if there is no such expense or income, or the User can't reach its Workspace.</summary>
    public Task<GetTransactionResponse?> HandleAsync(Guid userId, Guid transactionId, CancellationToken cancellationToken)
    {
        var recurringTransactions = db.RecurringTransactionsOf(userId);
        return db.TransactionsOf(userId, TransactionType.Ordinary)
            .Where(transaction => transaction.Id == transactionId)
            .Join(
                db.Accounts,
                transaction => transaction.AccountId,
                account => account.Id,
                (transaction, account) => new { transaction, account })
            .LeftJoin(db.Transactions, side => side.transaction.OtherSideId, other => other.Id, (side, other) => new { side.transaction, side.account, other })
            .LeftJoin(
                db.Accounts,
                sides => sides.other!.AccountId,
                otherAccount => otherAccount.Id,
                (sides, otherAccount) => new GetTransactionResponse(
                    sides.transaction.Id,
                    new GetTransactionAccount(sides.account.Id, sides.account.Name, sides.account.Currency),
                    sides.transaction.Amount,
                    sides.transaction.Date,
                    // Only an opening transaction has none.
                    sides.transaction.Title!,
                    sides.transaction.Payee,
                    otherAccount == null ? null : new OtherAccount(otherAccount.Id, otherAccount.Name),
                    sides.transaction.Description,
                    recurringTransactions
                        .Where(recurring => recurring.Id == sides.transaction.RecurringTransactionId)
                        .Select(recurring => new GetTransactionRecurringTransaction(recurring.Id, recurring.Title))
                        .SingleOrDefault(),
                    sides.transaction.Version,
                    sides.other == null ? null : sides.other.Version))
            .SingleOrDefaultAsync(cancellationToken);
    }
}
