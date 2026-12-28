namespace Kontorfish.Api.Common.RecurringTransactions;

public static class RecurringTransactionOrder
{
    /// <summary>
    /// The active ones first, the nearest next date at the top, then the ended ones, the one that ended last at the top.
    /// </summary>
    /// <remarks>
    /// Not in SQL, where the order of the titles would depend on the collation of the self-hoster's database.
    /// </remarks>
    public static IEnumerable<T> InListOrder<T>(this IReadOnlyCollection<T> items, Func<T, RecurringTransaction> recurringOf)
    {
        var active = items.Where(item => !recurringOf(item).IsEnded).OrderBy(item => recurringOf(item).NextDate);
        var ended = items.Where(item => recurringOf(item).IsEnded).OrderByDescending(item => recurringOf(item).EndDate);
        return new[] { active, ended }.SelectMany(section => section
            .ThenBy(item => recurringOf(item).Title, StringComparer.InvariantCultureIgnoreCase)
            .ThenBy(item => recurringOf(item).Id));
    }
}
