using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.TimeZones;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Transactions.ListTransactions;

public sealed class ListTransactionsHandler(KontorfishDbContext db, TimeProvider time)
{
    /// <summary>Returns <c>null</c> if the Account doesn't exist or the User can't reach its Workspace.</summary>
    public async Task<ListTransactionsResponse?> HandleAsync(
        Guid userId, Guid accountId, string? timeZone, CancellationToken cancellationToken)
    {
        var today = TimeZoneName.FindOrUtc(timeZone).DayAt(time.GetUtcNow());
        var transactions = db.Transactions.Where(transaction => transaction.AccountId == accountId);
        var upcomingPart = transactions.FirstPart(db, upcoming: true, today);
        var transactionsPart = transactions.FirstPart(db, upcoming: false, today);
        // One SQL statement, so that the balances always match the transactions.
        var found = await db.AccountsOf(userId)
            .Where(account => account.Id == accountId)
            .WithBalances(today)
            .Select(found => new
            {
                Account = new TransactionsAccount(
                    found.Account.Id,
                    found.Account.Name,
                    found.Account.Currency,
                    found.Balance,
                    found.ProjectedBalance,
                    found.Account.Transactions.Any(transaction => transaction.Type == TransactionType.Opening)),
                Upcoming = upcomingPart.ToList(),
                Transactions = transactionsPart.ToList(),
            })
            .SingleOrDefaultAsync(cancellationToken);
        if (found is null)
        {
            return null;
        }

        var (upcoming, moreUpcoming) = TransactionPosition.Split(found.Upcoming, loaded => loaded.PositionIn(upcoming: true));
        var (listed, moreTransactions) = TransactionPosition.Split(found.Transactions, loaded => loaded.PositionIn(upcoming: false));
        return new ListTransactionsResponse(
            found.Account, [.. upcoming.Select(Listed)], moreUpcoming, [.. listed.Select(Listed)], moreTransactions);
    }

    private static ListedTransaction Listed(LoadedTransaction loaded) =>
        new(
            loaded.Id, loaded.Type, loaded.Date, loaded.Amount, loaded.Title, loaded.Payee, loaded.OtherAccount, loaded.RecurringTransactionId);
}
