using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.RecurringTransactions;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.RecurringTransactions.GetRecurringTransaction;

public sealed class GetRecurringTransactionHandler(KontorfishDbContext db)
{
    /// <summary>Returns <c>null</c> if there is no such recurring transaction, or the User can't reach its Workspace.</summary>
    public Task<GetRecurringTransactionResponse?> HandleAsync(
        Guid userId, Guid recurringTransactionId, CancellationToken cancellationToken) =>
        db.RecurringTransactionsOf(userId)
            .Where(recurring => recurring.Id == recurringTransactionId)
            .Join(
                db.Accounts,
                recurring => recurring.AccountId,
                account => account.Id,
                (recurring, account) => new GetRecurringTransactionResponse(
                    recurring.Id,
                    new GetRecurringTransactionAccount(account.Id, account.Name, account.Currency),
                    recurring.Amount,
                    recurring.Title,
                    recurring.Payee == null ? null : new NamedPayee(recurring.Payee.Id, recurring.Payee.Name),
                    db.Accounts
                        .Where(other => other.Id == recurring.OtherAccountId)
                        .Select(other => new OtherAccount(other.Id, other.Name))
                        .SingleOrDefault(),
                    recurring.Description,
                    recurring.IntervalCount,
                    recurring.IntervalUnit,
                    recurring.NextDate,
                    recurring.EndDate,
                    recurring.Version))
            .SingleOrDefaultAsync(cancellationToken);
}
