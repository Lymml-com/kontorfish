namespace Kontorfish.Api.Common.Accounts;

/// <summary>An Account with its balances, to select from in a query.</summary>
public sealed class AccountWithBalance
{
    public required Account Account { get; init; }

    /// <summary>The sum of the transactions up to and including today, in the minor unit of the Account's currency.</summary>
    public required long Balance { get; init; }

    /// <summary>The sum of all transactions, or <c>null</c> if none is upcoming.</summary>
    public required long? ProjectedBalance { get; init; }
}

/// <summary>The only place that decides what counts towards a balance (ADR 0012).</summary>
public static class Balances
{
    /// <param name="accounts">The Accounts to add up.</param>
    /// <param name="today">The day it is for the User.</param>
    public static IQueryable<AccountWithBalance> WithBalances(this IQueryable<Account> accounts, DateOnly today) =>
        accounts.Select(account => new AccountWithBalance
        {
            Account = account,
            // The same comparison as in IsUpcoming, which can't be translated to SQL.
            Balance = account.Transactions.Where(transaction => transaction.Date <= today).Sum(transaction => transaction.Amount),
            ProjectedBalance = account.Transactions.Any(transaction => transaction.Date > today)
                ? account.Transactions.Sum(transaction => transaction.Amount)
                : null,
        });

    /// <summary>Whether a transaction of this day doesn't count towards the balance yet.</summary>
    public static bool IsUpcoming(DateOnly date, DateOnly today) => date > today;
}
