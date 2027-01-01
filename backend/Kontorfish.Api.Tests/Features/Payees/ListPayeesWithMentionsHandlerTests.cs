using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.Common.Workspaces;
using Kontorfish.Api.Features.Payees.ListPayeesWithMentions;
using Kontorfish.Api.Tests.Testing;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.Extensions.Time.Testing;

namespace Kontorfish.Api.Tests.Features.Payees;

public sealed class ListPayeesWithMentionsHandlerTests : IDisposable
{
    private static readonly Guid Alice = Guid.NewGuid();
    private static readonly DateOnly Today = new(2026, 12, 23);

    private readonly KontorfishDbContext _db = InMemoryDatabase.Create();

    public void Dispose() => _db.Dispose();

    [Fact]
    public async Task Counts_the_transactions_and_recurring_transactions_that_name_each_payee()
    {
        var account = AddAccount(Alice);
        var rewe = AddPayee(account, "Rewe");
        var landlord = AddPayee(account, "Landlord");
        var gym = AddPayee(account, "Gym");
        AddTransaction(account, rewe, date: Today.AddDays(-30));
        AddTransaction(account, rewe, date: Today.AddDays(1));
        AddTransaction(account, landlord);
        AddTransaction(account, payee: null);
        AddRecurringTransaction(account, landlord);
        AddRecurringTransaction(account, gym);
        AddRecurringTransaction(account, gym);

        var payees = (await ReadAsync(period: new Period(Today, Today)))!.Payees;

        Assert.Equal(
            [(gym.Id, "Gym", 0, 2, gym.Version), (landlord.Id, "Landlord", 1, 1, landlord.Version), (rewe.Id, "Rewe", 2, 0, rewe.Version)],
            payees
                .Select(payee => (payee.Id, payee.Name, payee.TransactionCount, payee.RecurringTransactionCount, payee.Version))
                .OrderBy(payee => payee.Name, StringComparer.Ordinal));
    }

    [Fact]
    public async Task Adds_up_expenses_and_income_of_each_payee_apart_and_for_each_currency_on_its_own()
    {
        var euros = AddAccount(Alice);
        var dollars = AddAccount(euros.WorkspaceId, "USD");
        var rewe = AddPayee(euros, "Rewe");
        var edeka = AddPayee(euros, "Edeka");
        AddTransaction(dollars, rewe, 70);
        AddTransaction(euros, rewe, -1_000);
        AddTransaction(euros, rewe, -234);
        AddTransaction(euros, rewe, 50);
        AddTransaction(euros, edeka, -7);
        AddTransaction(euros, payee: null, -500);

        var payees = (await ReadAsync())!.Payees;

        var listedRewe = payees.Single(payee => payee.Id == rewe.Id);
        Assert.Equal([new("EUR", 1_234, 50), new("USD", 0, 70)], listedRewe.Totals);
        Assert.Equal(4, listedRewe.CountedTransactions);
        var listedEdeka = payees.Single(payee => payee.Id == edeka.Id);
        Assert.Equal([new("EUR", 7, 0)], listedEdeka.Totals);
        Assert.Equal(1, listedEdeka.CountedTransactions);
    }

    public static TheoryData<DateOnly?, DateOnly?, long, int> Periods => new()
    {
        { Today.AddDays(-9), Today.AddDays(-5), 30, 2 },
        { Today.AddDays(-5), null, 60, 2 },
        { null, Today.AddDays(-9), 11, 2 },
        { Today, Today.AddDays(9), 40, 1 },
        { Today.AddDays(1), null, 0, 0 },
        { null, null, 71, 4 },
    };

    [Theory]
    [MemberData(nameof(Periods))]
    public async Task Counts_only_transactions_up_to_today_from_the_first_to_the_last_day_of_the_period(
        DateOnly? from, DateOnly? to, long expenses, int count)
    {
        var account = AddAccount(Alice);
        var rewe = AddPayee(account, "Rewe");
        AddTransaction(account, rewe, -1, Today.AddDays(-10));
        AddTransaction(account, rewe, -10, Today.AddDays(-9));
        AddTransaction(account, rewe, -20, Today.AddDays(-5));
        AddTransaction(account, rewe, -40, Today);
        AddTransaction(account, rewe, -80, Today.AddDays(1));

        var payee = Assert.Single((await ReadAsync(period: new Period(from, to)))!.Payees);

        Assert.Equal(count == 0 ? [] : [new("EUR", expenses, 0)], payee.Totals);
        Assert.Equal(count, payee.CountedTransactions);
    }

    [Fact]
    public async Task Rejects_a_period_that_ends_before_it_starts_but_not_for_a_Workspace_out_of_reach()
    {
        var backwards = new Period(Today, Today.AddDays(-1));
        var own = AddAccount(Alice);
        var others = AddAccount(Guid.NewGuid());

        var rejected = await HandleAsync(own.WorkspaceId, backwards);
        var outOfReach = await HandleAsync(others.WorkspaceId, backwards);

        Assert.Equal(["period.endBeforeStart"], Assert.IsType<InvalidInput>(rejected.Result).Errors.Select(error => error.Code));
        Assert.IsType<NotFound>(outOfReach.Result);
    }

    [Fact]
    public async Task Lists_only_the_payees_of_a_Workspace_the_User_is_a_member_of()
    {
        var own = AddAccount(Alice);
        var others = AddAccount(Guid.NewGuid());
        AddTransaction(own, AddPayee(own, "Rewe"));
        AddTransaction(others, AddPayee(others, "Doctor"));

        Assert.Equal(["Rewe"], (await ReadAsync(own.WorkspaceId))?.Payees.Select(payee => payee.Name));
        Assert.Null(await ReadAsync(others.WorkspaceId));
    }

    private async Task<ListPayeesWithMentionsResponse?> ReadAsync(Guid? workspaceId = null, Period period = default) =>
        ((await HandleAsync(workspaceId, period)).Result as Ok<ListPayeesWithMentionsResponse>)?.Value;

    private async Task<Results<Ok<ListPayeesWithMentionsResponse>, NotFound, InvalidInput>> HandleAsync(Guid? workspaceId, Period period)
    {
        var ct = TestContext.Current.CancellationToken;
        await _db.SaveChangesAsync(ct);
        return await new ListPayeesWithMentionsHandler(
                _db, new FakeTimeProvider(new DateTimeOffset(Today, new TimeOnly(23, 30), TimeSpan.Zero)))
            .HandleAsync(Alice, workspaceId, "UTC", period, ct);
    }

    /// <summary>Adds an Account in a new Workspace with this member.</summary>
    private Account AddAccount(Guid member)
    {
        var workspace = new Workspace();
        workspace.Members.Add(new WorkspaceMember { UserId = member });
        _db.Workspaces.Add(workspace);
        return AddAccount(workspace.Id, "EUR");
    }

    private Account AddAccount(Guid workspaceId, string currency) => _db.Accounts.Add(
        new Account { WorkspaceId = workspaceId, Name = currency, Type = AccountType.Checking, Currency = currency }).Entity;

    private Payee AddPayee(Account account, string name) =>
        _db.Payees.Add(new Payee { WorkspaceId = account.WorkspaceId, Name = name }).Entity;

    private void AddTransaction(Account account, Payee? payee, long amount = -100, DateOnly? date = null) => _db.Transactions.Add(new Transaction
    {
        AccountId = account.Id,
        Type = TransactionType.Ordinary,
        Date = date ?? Today,
        Amount = amount,
        Currency = account.Currency,
        Title = "Shopping",
        Payee = payee,
        CreatedAt = new DateTimeOffset(2026, 12, 1, 12, 0, 0, TimeSpan.Zero),
        TimeZone = "UTC",
    });

    private void AddRecurringTransaction(Account account, Payee payee) => _db.RecurringTransactions.Add(new RecurringTransaction
    {
        AccountId = account.Id,
        Amount = -100,
        Currency = "EUR",
        Title = "Membership",
        Payee = payee,
        IntervalCount = 1,
        IntervalUnit = IntervalUnit.Months,
        NextDate = new DateOnly(2027, 1, 1),
        OriginalDay = 1,
        TimeZone = "UTC",
    });
}
