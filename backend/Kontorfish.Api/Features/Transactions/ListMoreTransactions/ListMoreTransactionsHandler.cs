using System.Diagnostics.CodeAnalysis;
using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Transactions.ListMoreTransactions;

[ExcludeFromCodeCoverage(Justification = "Only a query, which the integration tests run on PostgreSQL.")]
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

        var (date, opening, createdAt, id) = (position.Date, position.Opening, position.CreatedAt, position.Id);
        // The same order as in ListTransactions. Within a day, the opening transaction is last, and nothing follows it.
        var loaded = await (position.Upcoming
                ? account.Select(account => account.Transactions
                    .Where(transaction => transaction.Date > date
                        || (transaction.Date == date && !opening
                            && (transaction.Type == TransactionType.Opening
                                || EF.Functions.LessThan(
                                    ValueTuple.Create(transaction.CreatedAt, transaction.Id), ValueTuple.Create(createdAt, id)))))
                    .OrderBy(transaction => transaction.Date)
                    .ThenBy(transaction => transaction.Type == TransactionType.Opening)
                    .ThenByDescending(transaction => transaction.CreatedAt)
                    .ThenByDescending(transaction => transaction.Id)
                    .Take(TransactionPosition.PartSize + 1)
                    .Select(transaction => new Loaded(
                        transaction.Id,
                        transaction.Type,
                        transaction.Date,
                        transaction.Amount,
                        transaction.Title,
                        transaction.Payee,
                        transaction.CreatedAt))
                    .ToList())
                : account.Select(account => account.Transactions
                    .Where(transaction => transaction.Date < date
                        || (transaction.Date == date && !opening
                            && (transaction.Type == TransactionType.Opening
                                || EF.Functions.LessThan(
                                    ValueTuple.Create(transaction.CreatedAt, transaction.Id), ValueTuple.Create(createdAt, id)))))
                    .OrderByDescending(transaction => transaction.Date)
                    .ThenBy(transaction => transaction.Type == TransactionType.Opening)
                    .ThenByDescending(transaction => transaction.CreatedAt)
                    .ThenByDescending(transaction => transaction.Id)
                    .Take(TransactionPosition.PartSize + 1)
                    .Select(transaction => new Loaded(
                        transaction.Id,
                        transaction.Type,
                        transaction.Date,
                        transaction.Amount,
                        transaction.Title,
                        transaction.Payee,
                        transaction.CreatedAt))
                    .ToList()))
            .SingleOrDefaultAsync(cancellationToken);
        if (loaded is null)
        {
            return TypedResults.NotFound();
        }

        var (part, more) = TransactionPosition.Split(
            loaded,
            transaction => new TransactionPosition(
                position.Upcoming,
                transaction.Date,
                transaction.Type == TransactionType.Opening,
                transaction.CreatedAt,
                transaction.Id));
        return TypedResults.Ok(new ListMoreTransactionsResponse(
            [.. part.Select(transaction => new ContinuedTransaction(
                transaction.Id, transaction.Type, transaction.Date, transaction.Amount, transaction.Title, transaction.Payee))],
            more));
    }

    private sealed record Loaded(
        Guid Id, TransactionType Type, DateOnly Date, long Amount, string? Title, string? Payee, DateTimeOffset CreatedAt);
}
