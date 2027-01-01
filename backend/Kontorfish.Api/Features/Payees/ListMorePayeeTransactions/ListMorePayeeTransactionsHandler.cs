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
    /// when its first part was loaded, even if the day has changed since. The period limits only the section up to today.
    /// </summary>
    public async Task<Results<Ok<ListMorePayeeTransactionsResponse>, NotFound, InvalidInput>> HandleAsync(
        Guid userId, Guid payeeId, string? after, Period period, CancellationToken cancellationToken)
    {
        var payee = db.PayeesOf(userId).Where(payee => payee.Id == payeeId);
        List<InputError> errors = [];
        if (!TransactionPosition.TryParse(after, out var position))
        {
            errors.Add(new InputError("#/after", "after.invalid", "The position isn't one that a list of transactions returned."));
        }

        if (period.Error is { } error)
        {
            errors.Add(error);
        }

        if (position is null || errors.Count > 0)
        {
            return await payee.AnyAsync(cancellationToken) ? new InvalidInput(errors) : TypedResults.NotFound();
        }

        var transactions = db.Transactions.Where(transaction => transaction.PayeeId == payeeId);
        var part = (position.Upcoming ? transactions : transactions.In(period)).PartOfPayeeAfter(db, position);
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
