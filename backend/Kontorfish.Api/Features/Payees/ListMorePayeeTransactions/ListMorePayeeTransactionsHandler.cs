using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Payees.ListMorePayeeTransactions;

public sealed class ListMorePayeeTransactionsHandler(KontorfishDbContext db)
{
    /// <summary>
    /// Continues after the position alone, without asking which day is today: the section keeps the transactions it had
    /// when its first part was loaded, even if the day has changed since.
    /// </summary>
    public async Task<Results<Ok<ListMorePayeeTransactionsResponse>, NotFound, InvalidInput>> HandleAsync(
        Guid userId, Guid payeeId, string? after, CancellationToken cancellationToken)
    {
        var payee = db.PayeesOf(userId).Where(payee => payee.Id == payeeId);
        if (!TransactionPosition.TryParse(after, out var position))
        {
            return await payee.AnyAsync(cancellationToken)
                ? new InvalidInput(new InputError(
                    "#/after", "after.invalid", "The position isn't one that a list of transactions returned."))
                : TypedResults.NotFound();
        }

        var part = db.Transactions.Where(transaction => transaction.PayeeId == payeeId).PartOfPayeeAfter(db, position);
        var loaded = await payee.Select(payee => part.ToList()).SingleOrDefaultAsync(cancellationToken);
        if (loaded is null)
        {
            return TypedResults.NotFound();
        }

        var (continued, more) = TransactionPosition.Split(loaded, transaction => transaction.PositionIn(position.Upcoming));
        return TypedResults.Ok(new ListMorePayeeTransactionsResponse(
            [.. continued.Select(transaction => new ContinuedPayeeTransaction(
                transaction.Id,
                transaction.Date,
                transaction.Amount,
                transaction.Title,
                transaction.Account,
                transaction.RecurringTransactionId))],
            more));
    }
}
