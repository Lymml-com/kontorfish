using System.Linq.Expressions;
using System.Text.Json.Serialization;

namespace Kontorfish.Api.Common.Accounts;

/// <param name="Currency">ISO 4217 code of the currency of both sums.</param>
/// <param name="Expenses">The sum of the expenses in the currency's minor unit, without a sign: 0 or more.</param>
/// <param name="Income">The sum of the income in the currency's minor unit, 0 or more.</param>
public sealed record PayeeTotal(
    string Currency,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long Expenses,
    [property: JsonNumberHandling(JsonNumberHandling.Strict)] long Income);

public static class PayeeTotals
{
    /// <summary>The expenses and the income of one currency. It can also be used inside another query.</summary>
    public static readonly Expression<Func<IGrouping<string, Transaction>, PayeeTotal>> OfCurrency = inCurrency =>
        new PayeeTotal(
            inCurrency.Key,
            inCurrency.Sum(transaction => transaction.Amount < 0 ? -transaction.Amount : 0),
            inCurrency.Sum(transaction => transaction.Amount > 0 ? transaction.Amount : 0));

    /// <summary>The expenses and the income up to and including today, one entry for each currency, sorted by its code.</summary>
    /// <param name="transactions">Only expenses and income, neither transfers nor opening transactions.</param>
    /// <param name="today">The day it is for the User.</param>
    public static IQueryable<PayeeTotal> TotalsUpTo(this IQueryable<Transaction> transactions, DateOnly today) =>
        transactions
            // The same comparison as in Balances.IsUpcoming, which can't be translated to SQL.
            .Where(transaction => transaction.Date <= today)
            .GroupBy(transaction => transaction.Currency)
            .OrderBy(inCurrency => inCurrency.Key)
            .Select(OfCurrency);
}
