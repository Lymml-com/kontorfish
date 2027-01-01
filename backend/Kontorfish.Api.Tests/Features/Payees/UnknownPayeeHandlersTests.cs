using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.Features.Payees.GetUnknownPayeeOverview;
using Kontorfish.Api.Features.Payees.ListMoreUnknownPayeeTransactions;
using Kontorfish.Api.Tests.Testing;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.Extensions.Time.Testing;

namespace Kontorfish.Api.Tests.Features.Payees;

/// <summary>Both handlers together, because the second continues where the first left off.</summary>
public sealed class UnknownPayeeHandlersTests : IDisposable
{
    private static readonly Guid Alice = Guid.NewGuid();
    private static readonly DateOnly Today = new(2026, 12, 23);

    private readonly KontorfishDbContext _db = InMemoryDatabase.Create();

    public void Dispose() => _db.Dispose();

    [Fact]
    public async Task Stands_for_expenses_and_income_without_a_payee_in_all_Accounts_and_adds_up_each_currency()
    {
        var rewe = await _db.AddPayeeAsync(Alice, "Rewe");
        var wallet = AddAccount(rewe, "Wallet", "EUR");
        var travel = AddAccount(rewe, "Travel", "USD");
        Add(wallet, Today.AddDays(-1), -1_000);
        Add(wallet, Today.AddDays(-2), 50);
        Add(travel, Today, 70);
        Add(travel, Today.AddDays(1), -80);
        Add(wallet, Today, -9_000, payee: rewe);
        await SaveAsync();

        var overview = await ReadAsync();

        Assert.True(overview.Exists);
        Assert.Equal([new("EUR", 1_000, 50), new("USD", 0, 70)], overview.Totals);
        Assert.Equal([(70, "Travel"), (-1_000, "Wallet"), (50, "Wallet")], overview.Transactions.Select(Shown));
        Assert.Equal([(-80, "Travel")], overview.Upcoming.Select(Shown));

        static (long, string) Shown(PayeeTransaction transaction) => (transaction.Amount, transaction.Account.Name);
    }

    [Fact]
    public async Task Does_not_exist_for_what_has_or_can_not_have_a_payee()
    {
        var rewe = await _db.AddPayeeAsync(Alice, "Rewe");
        var wallet = AddAccount(rewe, "Wallet", "EUR");
        var savings = AddAccount(rewe, "Savings", "EUR");
        Add(wallet, Today, 5_000, type: TransactionType.Opening);
        Add(wallet, Today, -900, otherSideId: Guid.NewGuid());
        Add(savings, Today.AddDays(1), 900, otherSideId: Guid.NewGuid());
        Add(wallet, Today, -1, payee: rewe);
        AddRecurring(wallet, "Delivery pass", payee: rewe);
        AddRecurring(wallet, "Savings plan", otherAccount: savings);
        await SaveAsync();

        var overview = await ReadAsync();

        Assert.False(overview.Exists);
        Assert.Empty(overview.Totals);
        Assert.Empty(overview.Transactions);
        Assert.Empty(overview.Upcoming);
        Assert.Empty(overview.RecurringTransactions);
    }

    [Fact]
    public async Task Exists_for_a_recurring_transaction_alone_which_does_not_count_towards_the_totals()
    {
        var account = AddAccount(await _db.AddPayeeAsync(Alice, "Rewe"), "Wallet", "EUR");
        AddRecurring(account, "Rent");
        await SaveAsync();

        var overview = await ReadAsync();

        Assert.True(overview.Exists);
        Assert.Equal([("Rent", "Wallet")], overview.RecurringTransactions.Select(recurring => (recurring.Title, recurring.Account.Name)));
        Assert.Empty(overview.Totals);
    }

    [Fact]
    public async Task Exists_even_if_everything_is_outside_of_the_period()
    {
        var account = AddAccount(await _db.AddPayeeAsync(Alice, "Rewe"), "Wallet", "EUR");
        Add(account, Today.AddDays(-9), -1);
        await SaveAsync();

        var overview = await ReadAsync(new Period(Today, null));

        Assert.True(overview.Exists);
        Assert.Empty(overview.Totals);
        Assert.Empty(overview.Transactions);
    }

    [Theory]
    [InlineData(-1, 52, 60)]
    [InlineData(1, 51, 70)]
    public async Task Further_parts_stay_within_the_period_up_to_today_but_not_after_it(int direction, int first, int last)
    {
        var rewe = await _db.AddPayeeAsync(Alice, "Rewe");
        var account = AddAccount(rewe, "Wallet", "EUR");
        for (var i = 1; i <= 70; i++)
        {
            Add(account, Today.AddDays(direction * i), -i);
            Add(account, Today.AddDays(direction * i), -900, otherSideId: Guid.NewGuid());
            Add(account, Today.AddDays(direction * i), -900, payee: rewe);
        }

        await SaveAsync();
        var period = new Period(Today.AddDays(-60), Today.AddDays(-2));

        var overview = await ReadAsync(period);
        var more = Assert.IsType<Ok<ListMoreUnknownPayeeTransactionsResponse>>(
            (await HandleMoreAsync(direction < 0 ? overview.MoreTransactions : overview.MoreUpcoming, period)).Result).Value!;

        Assert.Equal(Enumerable.Range(first, last - first + 1).Select(i => (long)-i), more.Transactions.Select(t => t.Amount));
        Assert.Null(more.More);
    }

    [Fact]
    public async Task Rejects_a_period_that_ends_before_it_starts_and_a_position_that_no_list_returned()
    {
        await _db.AddPayeeAsync(Alice, "Rewe");
        var backwards = new Period(Today, Today.AddDays(-1));

        Assert.Equal(["period.endBeforeStart"], CodesOf((await HandleAsync(backwards)).Result));
        Assert.Equal(["after.invalid", "period.endBeforeStart"], CodesOf((await HandleMoreAsync("nonsense", backwards)).Result));

        static IEnumerable<string> CodesOf(object result) => Assert.IsType<InvalidInput>(result).Errors.Select(error => error.Code);
    }

    [Fact]
    public async Task Reads_only_a_Workspace_the_User_is_a_member_of()
    {
        await _db.AddPayeeAsync(Alice, "Rewe");
        var bobs = await _db.AddPayeeAsync(Guid.NewGuid(), "Doctor");
        var account = AddAccount(bobs, "Bob's", "EUR");
        Add(account, Today, -1);
        AddRecurring(account, "Insurance");
        await SaveAsync();
        var backwards = new Period(Today, Today.AddDays(-1));

        Assert.False((await ReadAsync()).Exists);
        Assert.IsType<NotFound>((await HandleAsync(backwards, bobs.WorkspaceId)).Result);
        Assert.IsType<NotFound>((await HandleMoreAsync("nonsense", default, bobs.WorkspaceId)).Result);
    }

    private async Task<GetUnknownPayeeOverviewResponse> ReadAsync(Period period = default) =>
        Assert.IsType<Ok<GetUnknownPayeeOverviewResponse>>((await HandleAsync(period)).Result).Value!;

    private Task<Results<Ok<GetUnknownPayeeOverviewResponse>, NotFound, InvalidInput>> HandleAsync(
        Period period, Guid? workspaceId = null) =>
        new GetUnknownPayeeOverviewHandler(_db, new FakeTimeProvider(new DateTimeOffset(Today, new TimeOnly(12, 0), TimeSpan.Zero)))
            .HandleAsync(Alice, workspaceId, "UTC", period, TestContext.Current.CancellationToken);

    private Task<Results<Ok<ListMoreUnknownPayeeTransactionsResponse>, NotFound, InvalidInput>> HandleMoreAsync(
        string? after, Period period, Guid? workspaceId = null) =>
        new ListMoreUnknownPayeeTransactionsHandler(_db)
            .HandleAsync(Alice, workspaceId, after, period, TestContext.Current.CancellationToken);

    private Account AddAccount(Payee payee, string name, string currency) =>
        _db.Accounts.Add(new Account { WorkspaceId = payee.WorkspaceId, Name = name, Type = AccountType.Checking, Currency = currency }).Entity;

    private static void Add(
        Account account,
        DateOnly date,
        long amount,
        Payee? payee = null,
        Guid? otherSideId = null,
        TransactionType type = TransactionType.Ordinary) =>
        account.Transactions.Add(new Transaction
        {
            Type = type,
            Date = date,
            Amount = amount,
            Currency = account.Currency,
            Title = "Shopping",
            Payee = payee,
            OtherSideId = otherSideId,
            CreatedAt = DateTimeOffset.UnixEpoch,
            TimeZone = "UTC",
        });

    private void AddRecurring(Account account, string title, Payee? payee = null, Account? otherAccount = null)
    {
        var recurring = new RecurringTransaction
        {
            AccountId = account.Id,
            Amount = -100,
            Currency = account.Currency,
            Title = title,
            IntervalCount = 1,
            IntervalUnit = IntervalUnit.Months,
            NextDate = Today.AddDays(9),
            OriginalDay = 1,
            TimeZone = "UTC",
        };
        recurring.ChangePayee(payee);
        recurring.ChangeOtherAccount(otherAccount);
        _db.RecurringTransactions.Add(recurring);
    }

    private Task<int> SaveAsync() => _db.SaveChangesAsync(TestContext.Current.CancellationToken);
}
