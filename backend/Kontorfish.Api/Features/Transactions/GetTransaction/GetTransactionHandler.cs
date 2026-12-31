using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.RecurringTransactions;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Transactions.GetTransaction;

public sealed class GetTransactionHandler(KontorfishDbContext db)
{
    /// <summary>Returns <c>null</c> if there is no such transaction, or the User can't reach its Workspace.</summary>
    public Task<GetTransactionResponse?> HandleAsync(Guid userId, Guid transactionId, CancellationToken cancellationToken)
    {
        var recurringTransactions = db.RecurringTransactionsOf(userId);
        return db.TransactionsOf(userId)
            .Where(transaction => transaction.Id == transactionId)
            .WithOtherSides(db)
            .Join(
                db.Accounts,
                sides => sides.Transaction.AccountId,
                account => account.Id,
                (sides, account) => new GetTransactionResponse(
                    sides.Transaction.Id,
                    sides.Transaction.Type,
                    new GetTransactionAccount(account.Id, account.Name, account.Currency),
                    sides.Transaction.Amount,
                    sides.Transaction.Date,
                    sides.Transaction.Title,
                    sides.Transaction.Payee == null ? null : new NamedPayee(sides.Transaction.Payee.Id, sides.Transaction.Payee.Name),
                    sides.OtherAccount == null ? null : new OtherAccount(sides.OtherAccount.Id, sides.OtherAccount.Name),
                    sides.Other == null ? null : new GetTransactionOtherSide(sides.Other.Id, sides.Other.Date,
                        // Only an opening transaction has none, and that is never part of a transfer.
                        sides.Other.Title!),
                    sides.Transaction.Description,
                    recurringTransactions
                        .Where(recurring => recurring.Id == sides.RecurringTransactionId)
                        .Select(recurring => new GetTransactionRecurringTransaction(recurring.Id, recurring.Title))
                        .SingleOrDefault(),
                    sides.Transaction.Version,
                    sides.Other == null ? null : sides.Other.Version))
            .SingleOrDefaultAsync(cancellationToken);
    }
}
