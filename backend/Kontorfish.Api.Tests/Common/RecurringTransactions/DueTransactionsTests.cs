using System.Globalization;
using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.Tests.Testing;

namespace Kontorfish.Api.Tests.Common.RecurringTransactions;

public sealed class DueTransactionsTests : IDisposable
{
    private readonly KontorfishDbContext _db = InMemoryDatabase.Create();

    public void Dispose() => _db.Dispose();

    [Fact]
    public async Task Creates_an_ordinary_transaction_with_everything_from_the_rule_and_a_link_to_it()
    {
        var rent = await AddAsync("2027-01-31", timeZone: "Europe/Berlin");
        var now = new DateTimeOffset(2027, 1, 31, 12, 0, 0, TimeSpan.FromHours(1));

        await _db.CreateDueAsync(rent, now, TestContext.Current.CancellationToken);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);

        var created = Assert.Single(_db.Transactions);
        Assert.Equal(
            (rent.AccountId, TransactionType.Ordinary, new DateOnly(2027, 1, 31), -120_000, "EUR"),
            (created.AccountId, created.Type, created.Date, created.Amount, created.Currency));
        Assert.Equal(("Rent", "Flat 3"), (created.Title, created.Description));
        Assert.Equal((rent.Id, "Europe/Berlin"), (created.RecurringTransactionId, created.TimeZone));
        // PostgreSQL only accepts UTC.
        Assert.Equal((now, TimeSpan.Zero), (created.CreatedAt, created.CreatedAt.Offset));
        Assert.Equal(new DateOnly(2027, 1, 31), rent.LastHandledDate);
    }

    [Fact]
    public async Task With_another_Account_each_missed_date_gets_both_sides_and_only_the_own_one_is_linked_to_the_rule()
    {
        var plan = await AddAsync("2027-01-31");
        var savings = new Account { WorkspaceId = Guid.NewGuid(), Name = "Savings", Type = AccountType.Savings, Currency = "EUR" };
        _db.Accounts.Add(savings);
        plan.ChangeOtherAccount(savings);

        await _db.CreateDueAsync(plan, StartOf(Day("2027-02-28")), TestContext.Current.CancellationToken);

        Assert.Equal("2027-01-31 2027-01-31 2027-02-28 2027-02-28", await CreatedAsync());
        foreach (var side in _db.CreatedBy(plan.Id).ToList())
        {
            var other = _db.Transactions.Single(transaction => transaction.Id == side.OtherSideId);
            Assert.Equal((plan.AccountId, -120_000), (side.AccountId, side.Amount));
            Assert.Equal((savings.Id, 120_000, side.Id, null), (other.AccountId, other.Amount, other.OtherSideId, other.RecurringTransactionId));
            Assert.Equal((side.Date, "Rent", "Flat 3"), (other.Date, other.Title, other.Description));
        }
    }

    [Theory]
    [InlineData(1, IntervalUnit.Weeks, "2027-01-01", "2027-01-08 2027-01-15 2027-01-22")]
    [InlineData(2, IntervalUnit.Weeks, "2027-12-20", "2028-01-03 2028-01-17 2028-01-31")]
    [InlineData(1, IntervalUnit.Months, "2027-11-15", "2027-12-15 2028-01-15 2028-02-15")]
    [InlineData(3, IntervalUnit.Months, "2027-08-01", "2027-11-01 2028-02-01 2028-05-01")]
    [InlineData(1, IntervalUnit.Years, "2027-06-30", "2028-06-30 2029-06-30 2030-06-30")]
    [InlineData(100, IntervalUnit.Years, "2027-06-30", "2127-06-30 2227-06-30 2327-06-30")]
    // The original day comes back after a month that doesn't have it.
    [InlineData(1, IntervalUnit.Months, "2027-01-31", "2027-02-28 2027-03-31 2027-04-30")]
    [InlineData(1, IntervalUnit.Months, "2028-01-30", "2028-02-29 2028-03-30 2028-04-30")]
    [InlineData(6, IntervalUnit.Months, "2027-08-31", "2028-02-29 2028-08-31 2029-02-28")]
    [InlineData(1, IntervalUnit.Months, "2027-02-28", "2027-03-28 2027-04-28 2027-05-28")]
    [InlineData(1, IntervalUnit.Years, "2028-02-29", "2029-02-28 2030-02-28 2031-02-28")]
    [InlineData(2, IntervalUnit.Years, "2028-02-29", "2030-02-28 2032-02-29 2034-02-28")]
    public async Task Moves_on_by_the_interval_one_date_at_a_time(int count, IntervalUnit unit, string first, string following)
    {
        var recurring = await AddAsync(first, count, unit);

        foreach (var next in following.Split(' '))
        {
            var due = recurring.NextDate;
            await _db.CreateDueAsync(recurring, StartOf(due), TestContext.Current.CancellationToken);

            Assert.Equal((due, Day(next)), (recurring.LastHandledDate, recurring.NextDate));
        }
    }

    [Theory]
    [InlineData(1, IntervalUnit.Weeks, "2027-01-31", "2027-02-20", "2027-01-31 2027-02-07 2027-02-14", "2027-02-21")]
    [InlineData(1, IntervalUnit.Months, "2027-01-31", "2027-04-29", "2027-01-31 2027-02-28 2027-03-31", "2027-04-30")]
    [InlineData(1, IntervalUnit.Years, "2027-12-24", "2029-12-24", "2027-12-24 2028-12-24 2029-12-24", "2030-12-24")]
    public async Task Creates_every_missed_date_up_to_and_including_today(
        int count, IntervalUnit unit, string next, string today, string created, string nextAfter)
    {
        var recurring = await AddAsync(next, count, unit);

        await _db.CreateDueAsync(recurring, StartOf(Day(today)), TestContext.Current.CancellationToken);
        await _db.CreateDueAsync(recurring, StartOf(Day(today)), TestContext.Current.CancellationToken);

        Assert.Equal(created, await CreatedAsync());
        Assert.Equal(Day(nextAfter), recurring.NextDate);
    }

    [Theory]
    [InlineData("2027-03-31", "2027-01-31 2027-02-28 2027-03-31")]
    [InlineData("2027-03-30", "2027-01-31 2027-02-28")]
    [InlineData("2027-01-31", "2027-01-31")]
    [InlineData("2027-01-30", "")]
    public async Task Creates_nothing_after_the_end_date(string end, string created)
    {
        var recurring = await AddAsync("2027-01-31", end: end);

        await _db.CreateDueAsync(recurring, StartOf(new DateOnly(2027, 12, 31)), TestContext.Current.CancellationToken);

        Assert.Equal(created, await CreatedAsync());
        Assert.True(recurring.IsEnded);
    }

    [Fact]
    public async Task Leaves_a_rule_alone_that_is_not_due_yet()
    {
        var recurring = await AddAsync("2027-01-31");

        await _db.CreateDueAsync(recurring, StartOf(new DateOnly(2027, 1, 30)), TestContext.Current.CancellationToken);

        Assert.Equal("", await CreatedAsync());
        Assert.Equal((new DateOnly(2027, 1, 31), null), (recurring.NextDate, recurring.LastHandledDate));
    }

    [Theory]
    [InlineData(0, IntervalUnit.Weeks)]
    [InlineData(0, IntervalUnit.Months)]
    [InlineData(0, IntervalUnit.Years)]
    [InlineData(-1, IntervalUnit.Weeks)]
    [InlineData(-1, IntervalUnit.Months)]
    public async Task Fails_instead_of_going_on_forever_if_the_date_does_not_move_on(int count, IntervalUnit unit)
    {
        var recurring = await AddAsync("2027-01-31", count, unit);
        // An endless loop would otherwise use up the memory.
        var created = 0;
        _db.ChangeTracker.Tracked += (_, _) => Assert.True(++created <= 10, "It goes on forever.");

        await Assert.ThrowsAsync<InvalidOperationException>(
            () => _db.CreateDueAsync(recurring, StartOf(new DateOnly(2027, 1, 31)), TestContext.Current.CancellationToken));
    }

    [Theory]
    [InlineData("Pacific/Kiritimati", "2027-01-10", "2027-01-09T10:00Z")]
    [InlineData("Pacific/Pago_Pago", "2027-01-10", "2027-01-10T11:00Z")]
    // Berlin's clocks change on 28 March and 31 October.
    [InlineData("Europe/Berlin", "2027-03-28", "2027-03-27T23:00Z")]
    [InlineData("Europe/Berlin", "2027-03-29", "2027-03-28T22:00Z")]
    [InlineData("Europe/Berlin", "2027-10-31", "2027-10-30T22:00Z")]
    [InlineData("Europe/Berlin", "2027-11-01", "2027-10-31T23:00Z")]
    public async Task A_day_begins_at_midnight_in_the_time_zone_of_the_rule(string timeZone, string date, string midnight)
    {
        var recurring = await AddAsync(date, timeZone: timeZone);
        var begins = DateTimeOffset.Parse(midnight, CultureInfo.InvariantCulture);

        await _db.CreateDueAsync(recurring, begins.AddSeconds(-1), TestContext.Current.CancellationToken);
        Assert.Equal("", await CreatedAsync());

        await _db.CreateDueAsync(recurring, begins, TestContext.Current.CancellationToken);
        Assert.Equal(date, await CreatedAsync());
    }

    private static DateOnly Day(string day) => DateOnly.Parse(day, CultureInfo.InvariantCulture);

    private static DateTimeOffset StartOf(DateOnly day) => new(day, TimeOnly.MinValue, TimeSpan.Zero);

    /// <summary>The days of all created transactions.</summary>
    private async Task<string> CreatedAsync()
    {
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return string.Join(' ', _db.Transactions.Select(transaction => transaction.Date).Order().AsEnumerable()
            .Select(date => date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)));
    }

    private async Task<RecurringTransaction> AddAsync(
        string next, int count = 1, IntervalUnit unit = IntervalUnit.Months, string? end = null, string timeZone = "UTC")
    {
        var recurring = new RecurringTransaction
        {
            AccountId = Guid.NewGuid(),
            Amount = -120_000,
            Currency = "EUR",
            Title = "Rent",
            Description = "Flat 3",
            IntervalCount = count,
            IntervalUnit = unit,
            NextDate = Day(next),
            OriginalDay = Day(next).Day,
            EndDate = end is null ? null : Day(end),
            TimeZone = timeZone,
        };
        _db.RecurringTransactions.Add(recurring);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return recurring;
    }
}
