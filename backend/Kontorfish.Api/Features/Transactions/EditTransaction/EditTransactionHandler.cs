using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Transactions.EditTransaction;

public sealed class EditTransactionHandler(KontorfishDbContext db, TimeProvider time)
{
    public async Task<Results<NoContent, InvalidInput, NotFound>> HandleAsync(
        Guid userId, Guid transactionId, EditTransactionRequest request, CancellationToken cancellationToken)
    {
        var found = db.TransactionsOf(userId, TransactionType.Ordinary).Where(transaction => transaction.Id == transactionId);

        // Before the input, so that nobody learns from an error that the transaction exists.
        var currency = await found.Select(transaction => transaction.Currency).SingleOrDefaultAsync(cancellationToken);
        if (currency is null)
        {
            return TypedResults.NotFound();
        }

        if (!request.TryRead(currency, time.GetUtcNow(), out var details, out var errors))
        {
            return new InvalidInput(errors);
        }

        // Always writes every field. SaveChanges writes only those that differ from what was read, which could mix two
        // overlapping edits.
        var saved = await found.ExecuteUpdateAsync(
            update => update
                .SetProperty(transaction => transaction.Amount, details.Amount)
                .SetProperty(transaction => transaction.Date, details.Date)
                .SetProperty(transaction => transaction.Title, details.Title)
                .SetProperty(transaction => transaction.Payee, details.Payee)
                .SetProperty(transaction => transaction.Description, details.Description),
            cancellationToken);

        // It may have been deleted since it was read.
        return saved == 0 ? TypedResults.NotFound() : TypedResults.NoContent();
    }
}
