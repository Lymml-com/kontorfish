using Kontorfish.Api.Common.Errors;

namespace Kontorfish.Api.Common.Accounts;

/// <summary>The days that the transactions up to today are limited to (ADR 0023).</summary>
/// <param name="From">The first day, or <c>null</c> if nothing limits how early they can be.</param>
/// <param name="To">The last day, or <c>null</c> if nothing but today limits how late they can be.</param>
public readonly record struct Period(DateOnly? From, DateOnly? To)
{
    public const string FromDescription = "The first day of the period, included. Without it, the period has no beginning.";

    public const string ToDescription =
        "The last day of the period, included. Without it, the period goes on. Transactions after today never count, even if it is later.";

    /// <summary>What is wrong with it, or <c>null</c> if it is valid.</summary>
    public InputError? Error => To < From
        ? new InputError("#/to", "period.endBeforeStart", "The last day of the period can't be before the first.")
        : null;
}

public static class PeriodQueries
{
    public static IQueryable<Transaction> In(this IQueryable<Transaction> transactions, Period period)
    {
        if (period.From is { } from)
        {
            transactions = transactions.Where(transaction => transaction.Date >= from);
        }

        return period.To is { } to ? transactions.Where(transaction => transaction.Date <= to) : transactions;
    }
}
