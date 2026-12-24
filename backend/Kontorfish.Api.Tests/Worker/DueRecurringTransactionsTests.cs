using System.Globalization;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.Tests.Testing;
using Kontorfish.Worker;

namespace Kontorfish.Api.Tests.Worker;

public sealed class DueRecurringTransactionsTests
{
    [Fact]
    public async Task Finds_what_can_be_due_in_any_time_zone_the_longest_due_first()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var db = InMemoryDatabase.Create();
        db.RecurringTransactions.AddRange(
            Recurring("Due today", "2027-01-31"),
            Recurring("Missed", "2026-11-30"),
            Recurring("Due where the day begins first", "2027-02-01"),
            Recurring("Not due anywhere", "2027-02-02"),
            Recurring("Last date is due", "2027-01-30", end: "2027-01-30"),
            Recurring("Ended", "2027-01-29", end: "2027-01-28"));
        await db.SaveChangesAsync(ct);

        // Kiritimati is 14 hours ahead of UTC.
        var beforeMidnight = await db.FindPossiblyDueAsync(new DateTimeOffset(2027, 1, 31, 9, 59, 59, TimeSpan.Zero), ct);
        var atMidnight = await db.FindPossiblyDueAsync(new DateTimeOffset(2027, 1, 31, 10, 0, 0, TimeSpan.Zero), ct);

        string[] due = ["Missed", "Last date is due", "Due today"];
        Assert.Equal(due, TitlesOf(beforeMidnight));
        Assert.Equal([.. due, "Due where the day begins first"], TitlesOf(atMidnight));

        IEnumerable<string> TitlesOf(List<Guid> ids) => ids.Select(id => db.RecurringTransactions.Single(r => r.Id == id).Title);
    }

    private static RecurringTransaction Recurring(string title, string next, string? end = null) => new()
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
        TimeZone = "UTC",
    };

    private static DateOnly Day(string day) => DateOnly.Parse(day, CultureInfo.InvariantCulture);
}
