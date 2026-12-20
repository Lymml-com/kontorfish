namespace Kontorfish.Api.Common.Accounts;

/// <summary>An Account with its balance, to select from in a query.</summary>
public sealed class AccountWithBalance
{
    public required Account Account { get; init; }

    /// <summary>In the minor unit of the Account's currency.</summary>
    public required long Balance { get; init; }
}

/// <summary>The only place that decides what counts towards a balance (ADR 0012).</summary>
public static class Balances
{
    public static IQueryable<AccountWithBalance> WithBalances(this IQueryable<Account> accounts) =>
        accounts.Select(account => new AccountWithBalance
        {
            Account = account,
            Balance = account.Transactions.Sum(transaction => transaction.Amount),
        });
}
