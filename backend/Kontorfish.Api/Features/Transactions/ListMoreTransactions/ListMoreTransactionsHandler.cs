using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Transactions.ListMoreTransactions;

public sealed class ListMoreTransactionsHandler(KontorfishDbContext db)
{
    /// <summary>
    /// Continues after the position alone, without asking which day is today: the section keeps the transactions it had
    /// when its first part was loaded, even if the day has changed since.
    /// </summary>
    public async Task<Results<Ok<ListMoreTransactionsResponse>, NotFound, InvalidInput>> HandleAsync(
        Guid userId, Guid accountId, string? after, CancellationToken cancellationToken)
    {
        var account = db.AccountsOf(userId).Where(account => account.Id == accountId);
        if (!TransactionPosition.TryParse(after, out var position))
        {
            return await account.AnyAsync(cancellationToken)
                ? new InvalidInput(new InputError(
                    "#/after", "after.invalid", "The position isn't one that a list of transactions returned."))
                : TypedResults.NotFound();
        }

        var part = db.Transactions.Where(transaction => transaction.AccountId == accountId).PartAfter(db, position);
        var loaded = await account.Select(account => part.ToList()).SingleOrDefaultAsync(cancellationToken);
        if (loaded is null)
        {
            return TypedResults.NotFound();
        }

        var (continued, more) = TransactionPosition.Split(loaded, transaction => transaction.PositionIn(position.Upcoming));
        return TypedResults.Ok(new ListMoreTransactionsResponse(
            [.. continued.Select(transaction => new ContinuedTransaction(
                transaction.Id,
                transaction.Type,
                transaction.Date,
                transaction.Amount,
                transaction.Title,
                transaction.Payee,
                transaction.OtherAccount,
                transaction.RecurringTransactionId))],
            more));
    }
}
