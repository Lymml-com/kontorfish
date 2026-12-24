using System.Globalization;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.Tests.Testing;
using Kontorfish.Worker;

namespace Kontorfish.Api.Tests.Worker;

public sealed class DueRecurringTransactionsTests
{
    [Fact]
    public async Task Finds_what_is_due_in_its_own_time_zone_the_longest_due_first()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var db = InMemoryDatabase.Create();
        db.RecurringTransactions.AddRange(
            Recurring("Due today", "2027-01-31"),
            Recurring("Missed", "2026-11-30"),
            Recurring("Due tomorrow", "2027-02-01"),
            Recurring("Due where the day begins first", "2027-02-01", timeZone: "Pacific/Kiritimati"),
            Recurring("Due where the day begins last", "2027-01-31", timeZone: "Pacific/Pago_Pago"),
            Recurring("Last date is due", "2027-01-30", end: "2027-01-30"),
            Recurring("Ended", "2027-01-29", end: "2027-01-28"));
        await db.SaveChangesAsync(ct);

        // Kiritimati is 14 hours ahead of UTC and Pago Pago 11 hours behind.
        Assert.Equal(["Missed", "Last date is due", "Due today"], await FindAsync(new(2027, 1, 31, 9, 59, 59, TimeSpan.Zero)));
        Assert.Equal(
            ["Missed", "Last date is due", "Due today", "Due where the day begins first"],
            await FindAsync(new(2027, 1, 31, 10, 0, 0, TimeSpan.Zero)));
        Assert.Equal(
            ["Missed", "Last date is due", "Due today", "Due where the day begins last", "Due where the day begins first"],
            await FindAsync(new(2027, 1, 31, 11, 0, 0, TimeSpan.Zero)));

        async Task<IEnumerable<string>> FindAsync(DateTimeOffset now) =>
            (await db.FindDueAsync(now, ct)).Select(id => db.RecurringTransactions.Single(r => r.Id == id).Title);
    }

    [Fact]
    public async Task Finds_one_whose_time_zone_is_unknown_so_that_its_failure_is_noticed()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var db = InMemoryDatabase.Create();
        db.RecurringTransactions.Add(Recurring("Broken", "2027-01-31", timeZone: "Not/AZone"));
        await db.SaveChangesAsync(ct);

        Assert.Single(await db.FindDueAsync(new(2027, 1, 31, 0, 0, 0, TimeSpan.Zero), ct));
    }

    private static RecurringTransaction Recurring(string title, string next, string? end = null, string timeZone = "UTC") => new()
    {
        AccountId = Guid.NewGuid(),
        Amount = -1,
        Currency = "EUR",
        Title = title,
        IntervalCount = 1,
        IntervalUnit = IntervalUnit.Months,
        NextDate = Day(next),
        OriginalDay = Day(next).Day,
        EndDate = end is null ? null : Day(end),
        TimeZone = timeZone,
    };

    private static DateOnly Day(string day) => DateOnly.Parse(day, CultureInfo.InvariantCulture);
}
