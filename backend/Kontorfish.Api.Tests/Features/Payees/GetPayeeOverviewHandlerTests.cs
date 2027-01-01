using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.Features.Payees.GetPayeeOverview;
using Kontorfish.Api.Tests.Testing;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.Extensions.Time.Testing;

namespace Kontorfish.Api.Tests.Features.Payees;

public sealed class GetPayeeOverviewHandlerTests : IDisposable
{
    private static readonly Guid Alice = Guid.NewGuid();
    private static readonly DateOnly Today = new(2026, 12, 23);

    private readonly KontorfishDbContext _db = InMemoryDatabase.Create();

    public void Dispose() => _db.Dispose();

    [Fact]
    public async Task Adds_up_expenses_and_income_apart_and_for_each_currency_on_its_own()
    {
        var payee = await _db.AddPayeeAsync(Alice, "Rewe");
        await AddAccountAsync(payee, "USD", (Today, 70));
        await AddAccountAsync(payee, "EUR", (Today, -1_000), (Today.AddDays(-9), -200), (Today, 50));
        await AddAccountAsync(payee, "EUR", (Today.AddDays(-1), -34));

        Assert.Equal([new("EUR", 1_234, 50), new("USD", 0, 70)], (await ReadAsync(payee.Id))!.Totals);
    }

    [Fact]
    public async Task Leaves_out_upcoming_transactions_and_other_payees()
    {
        var payee = await _db.AddPayeeAsync(Alice, "Rewe");
        await AddAccountAsync(payee, "EUR", (Today.AddDays(1), -1_000));
        await AddAccountAsync(await _db.AddPayeeAsync(Alice, "Edeka"), "EUR", (Today, -1_000));

        var overview = await ReadAsync(payee.Id);

        Assert.Equal("Rewe", overview!.Name);
        Assert.Empty(overview.Totals);
    }

    public static TheoryData<DateOnly?, DateOnly?, long[]> Periods => new()
    {
        { Today.AddDays(-9), Today.AddDays(-5), [-20, -10] },
        { Today.AddDays(-5), null, [-40, -20] },
        { null, Today.AddDays(-9), [-10, -1] },
        { Today, Today, [-40] },
        { Today.AddDays(-4), Today.AddDays(9), [-40] },
        { Today.AddDays(1), null, [] },
        { null, null, [-40, -20, -10, -1] },
    };

    [Theory]
    [MemberData(nameof(Periods))]
    public async Task Limits_the_totals_and_the_transactions_up_to_today_to_the_days_from_the_first_to_the_last_one(
        DateOnly? from, DateOnly? to, long[] amounts)
    {
        var payee = await _db.AddPayeeAsync(Alice, "Rewe");
        await AddAccountAsync(
            payee, "EUR", (Today.AddDays(-10), -1), (Today.AddDays(-9), -10), (Today.AddDays(-5), -20), (Today, -40), (Today.AddDays(1), -80));
        await AddRecurringAsync(payee, "Delivery pass", Today.AddDays(30));

        var overview = await ReadAsync(payee.Id, new Period(from, to));

        Assert.Equal(amounts, overview!.Transactions.Select(transaction => transaction.Amount));
        Assert.Equal(-amounts.Sum(), overview.Totals.Sum(total => total.Expenses));
        Assert.Equal([-80], overview.Upcoming.Select(transaction => transaction.Amount));
        Assert.Equal(["Delivery pass"], overview.RecurringTransactions.Select(recurring => recurring.Title));
    }

    [Fact]
    public async Task Rejects_a_period_that_ends_before_it_starts_but_not_for_a_payee_out_of_reach()
    {
        var backwards = new Period(Today, Today.AddDays(-1));
        var rejected = await HandleAsync((await _db.AddPayeeAsync(Alice, "Rewe")).Id, backwards);
        var outOfReach = await HandleAsync((await _db.AddPayeeAsync(Guid.NewGuid(), "Doctor")).Id, backwards);

        Assert.Equal(["period.endBeforeStart"], Assert.IsType<InvalidInput>(rejected.Result).Errors.Select(error => error.Code));
        Assert.IsType<NotFound>(outOfReach.Result);
    }

    [Fact]
    public async Task Lists_the_active_recurring_transactions_by_next_date_and_then_the_ended_ones_without_adding_them_up()
    {
        var payee = await _db.AddPayeeAsync(Alice, "Rewe");
        await AddRecurringAsync(payee, "Ended first", Today.AddDays(9), Today.AddDays(-9));
        await AddRecurringAsync(payee, "Later", Today.AddDays(9));
        await AddRecurringAsync(payee, "Ended last", Today.AddDays(9), Today.AddDays(-1));
        await AddRecurringAsync(payee, "Next", Today.AddDays(1), Today.AddDays(1));
        await AddRecurringAsync(await _db.AddPayeeAsync(Alice, "Edeka"), "Another payee's", Today.AddDays(1));

        var overview = await ReadAsync(payee.Id);

        Assert.Equal(
            [("Next", false), ("Later", false), ("Ended last", true), ("Ended first", true)],
            overview!.RecurringTransactions.Select(recurring => (recurring.Title, recurring.IsEnded)));
        Assert.Empty(overview.Totals);
    }

    [Fact]
    public async Task Reads_only_payees_in_a_Workspace_the_User_is_a_member_of() =>
        Assert.Null(await ReadAsync((await _db.AddPayeeAsync(Guid.NewGuid(), "Doctor")).Id));

    private async Task<GetPayeeOverviewResponse?> ReadAsync(Guid payee, Period period = default) =>
        ((await HandleAsync(payee, period)).Result as Ok<GetPayeeOverviewResponse>)?.Value;

    private Task<Results<Ok<GetPayeeOverviewResponse>, NotFound, InvalidInput>> HandleAsync(Guid payee, Period period) =>
        new GetPayeeOverviewHandler(_db, new FakeTimeProvider(new DateTimeOffset(2026, 12, 23, 23, 30, 0, TimeSpan.Zero)))
            .HandleAsync(Alice, payee, "UTC", period, TestContext.Current.CancellationToken);

    private async Task AddAccountAsync(Payee payee, string currency, params (DateOnly Date, long Amount)[] transactions)
    {
        var account = new Account { WorkspaceId = payee.WorkspaceId, Name = "Account", Type = AccountType.Checking, Currency = currency };
        foreach (var (date, amount) in transactions)
        {
            account.Transactions.Add(new Transaction
            {
                Type = TransactionType.Ordinary,
                Date = date,
                Amount = amount,
                Currency = currency,
                Title = "Shopping",
                Payee = payee,
                CreatedAt = DateTimeOffset.UnixEpoch,
                TimeZone = "UTC",
            });
        }

        _db.Accounts.Add(account);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
    }

    private async Task AddRecurringAsync(Payee payee, string title, DateOnly nextDate, DateOnly? endDate = null)
    {
        var account = new Account { WorkspaceId = payee.WorkspaceId, Name = title, Type = AccountType.Checking, Currency = "EUR" };
        _db.Accounts.Add(account);
        var recurring = new RecurringTransaction
        {
            AccountId = account.Id,
            Amount = -100,
            Currency = account.Currency,
            Title = title,
            IntervalCount = 1,
            IntervalUnit = IntervalUnit.Months,
            NextDate = nextDate,
            OriginalDay = nextDate.Day,
            EndDate = endDate,
            TimeZone = "UTC",
        };
        recurring.ChangePayee(payee);
        _db.RecurringTransactions.Add(recurring);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
    }
}
