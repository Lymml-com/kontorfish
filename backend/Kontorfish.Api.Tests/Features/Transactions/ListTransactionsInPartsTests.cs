using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Kontorfish.Api.Common.Workspaces;
using Kontorfish.Api.Features.Transactions.ListMoreTransactions;
using Kontorfish.Api.Features.Transactions.ListTransactions;
using Kontorfish.Api.Tests.Testing;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Kontorfish.Api.Tests.Features.Transactions;

/// <summary>Both handlers together, because the second continues where the first left off.</summary>
public sealed class ListTransactionsInPartsTests : IDisposable
{
    private static readonly Guid Alice = Guid.NewGuid();
    private static readonly DateOnly Today = new(2026, 12, 23);

    private readonly KontorfishDbContext _db = InMemoryDatabase.Create();
    private readonly List<string?> _past = [];

    public void Dispose() => _db.Dispose();

    [Fact]
    public async Task The_first_parts_hold_50_of_each_section_and_the_balances_count_all()
    {
        var account = await AddAccountAsync(Alice);
        await AddPastAsync(account, 60);
        for (var i = 1; i <= 3; i++)
        {
            await AddAsync(account, $"In {i} days", Today.AddDays(i));
        }

        var list = await ListAsync(Alice, account.Id);

        Assert.NotNull(list);
        Assert.Equal(_past.Take(50), list.Transactions.Select(transaction => transaction.Title));
        Assert.NotNull(list.MoreTransactions);
        Assert.Equal(["In 1 days", "In 2 days", "In 3 days"], list.Upcoming.Select(transaction => transaction.Title));
        Assert.Null(list.MoreUpcoming);
        Assert.Equal(60, list.Account.Balance);
        Assert.Equal(63, list.Account.ProjectedBalance);
    }

    [Fact]
    public async Task The_next_parts_continue_until_all_are_listed()
    {
        var account = await AddAccountAsync(Alice);
        await AddPastAsync(account, 120);

        var list = await ListAsync(Alice, account.Id);
        var second = await MoreAsync(Alice, account.Id, list!.MoreTransactions);
        var third = await MoreAsync(Alice, account.Id, second.More);

        Assert.Equal(
            _past,
            [.. list.Transactions.Select(t => t.Title), .. second.Transactions.Select(t => t.Title), .. third.Transactions.Select(t => t.Title)]);
        Assert.Null(third.More);
    }

    [Fact]
    public async Task Every_part_says_which_recurring_transaction_created_a_transaction()
    {
        var account = await AddAccountAsync(Alice);
        var (rent, salary, insurance) = (Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid());
        await AddAsync(account, "Rent", Today.AddDays(1), recurringTransactionId: rent);
        await AddAsync(account, "Salary", Today, recurringTransactionId: salary);
        await AddPastAsync(account, 49);
        await AddAsync(account, "Insurance", Today.AddDays(-60), recurringTransactionId: insurance);

        var list = await ListAsync(Alice, account.Id);
        var next = await MoreAsync(Alice, account.Id, list!.MoreTransactions);

        Assert.Equal(rent, Assert.Single(list.Upcoming).RecurringTransactionId);
        Assert.Equal(
            [("Salary", salary)],
            list.Transactions.Where(t => t.RecurringTransactionId is not null).Select(t => (t.Title, t.RecurringTransactionId!.Value)));
        Assert.Equal(insurance, Assert.Single(next.Transactions).RecurringTransactionId);
    }

    [Fact]
    public async Task Every_part_says_which_recurring_transaction_created_the_other_side_of_a_transfer()
    {
        var savings = await AddAccountAsync(Alice);
        var checking = new Account { WorkspaceId = savings.WorkspaceId, Name = "Checking", Type = AccountType.Checking, Currency = "EUR" };
        _db.Accounts.Add(checking);
        var (upcoming, recent, old) = (Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid());
        await AddAsync(checking, "Next month", Today.AddDays(1), recurringTransactionId: upcoming);
        await AddAsync(checking, "Today", Today, recurringTransactionId: recent);
        await AddAsync(checking, "By hand", Today);
        await AddAsync(checking, "Long ago", Today.AddDays(-60), recurringTransactionId: old);
        foreach (var side in _db.Transactions.ToList())
        {
            _db.AddOtherSide(side, savings.Id);
        }

        await AddPastAsync(savings, 48);

        var list = await ListAsync(Alice, savings.Id);
        var next = await MoreAsync(Alice, savings.Id, list!.MoreTransactions);

        Assert.Equal(upcoming, Assert.Single(list.Upcoming).RecurringTransactionId);
        Assert.Equal(
            [("Today", recent)],
            list.Transactions.Where(t => t.RecurringTransactionId is not null).Select(t => (t.Title, t.RecurringTransactionId!.Value)));
        Assert.Equal(old, Assert.Single(next.Transactions).RecurringTransactionId);
    }

    [Fact]
    public async Task Every_part_names_the_Account_of_the_other_side_of_a_transfer()
    {
        var account = await AddAccountAsync(Alice);
        var savings = new Account { WorkspaceId = account.WorkspaceId, Name = "Savings", Type = AccountType.Savings, Currency = "EUR" };
        _db.Accounts.Add(savings);
        await AddAsync(account, "Next month", Today.AddDays(1));
        await AddPastAsync(account, 50);
        await AddAsync(account, "Long ago", Today.AddDays(-60));
        foreach (var side in _db.Transactions.Where(t => t.Title == "Next month" || t.Title == "Past 0" || t.Title == "Long ago").ToList())
        {
            _db.AddOtherSide(side, savings.Id);
        }

        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);

        var list = await ListAsync(Alice, account.Id);
        var next = await MoreAsync(Alice, account.Id, list!.MoreTransactions);

        var expected = new OtherAccount(savings.Id, "Savings");
        Assert.Equal(expected, Assert.Single(list.Upcoming).OtherAccount);
        Assert.Equal([("Past 0", expected)], list.Transactions.Where(t => t.OtherAccount is not null).Select(t => (t.Title, t.OtherAccount)));
        Assert.Equal(expected, Assert.Single(next.Transactions).OtherAccount);
    }

    [Fact]
    public async Task The_next_part_continues_after_a_deleted_transaction_that_ended_the_previous_one()
    {
        var account = await AddAccountAsync(Alice);
        await AddPastAsync(account, 52);
        var list = await ListAsync(Alice, account.Id);
        _db.Transactions.Remove(_db.Transactions.Single(transaction => transaction.Title == _past[49]));
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);

        var next = await MoreAsync(Alice, account.Id, list!.MoreTransactions);

        Assert.Equal(_past.Skip(50), next.Transactions.Select(transaction => transaction.Title));
    }

    [Fact]
    public async Task Nothing_follows_the_opening_transaction_on_its_day()
    {
        var account = await AddAccountAsync(Alice);
        await AddPastAsync(account, 49);
        await AddAsync(account, null, Today.AddDays(-60), TransactionType.Opening);
        await AddAsync(account, "Before the start", Today.AddDays(-61));

        var list = await ListAsync(Alice, account.Id);
        var next = await MoreAsync(Alice, account.Id, list!.MoreTransactions);

        Assert.Equal(TransactionType.Opening, list.Transactions[^1].Type);
        Assert.Equal(["Before the start"], next.Transactions.Select(transaction => transaction.Title));
    }

    [Fact]
    public async Task Another_Users_Account_is_not_found_whatever_the_position()
    {
        var account = await AddAccountAsync(Guid.NewGuid());
        await AddPastAsync(account, 51);
        var after = (await ListAsync(MemberOf(account), account.Id))!.MoreTransactions;

        Assert.Null(await ListAsync(Alice, account.Id));
        Assert.IsType<NotFound>((await HandleMoreAsync(Alice, account.Id, after)).Result);
        Assert.IsType<NotFound>((await HandleMoreAsync(Alice, account.Id, "nonsense")).Result);
    }

    [Fact]
    public async Task Rejects_a_position_that_no_list_returned()
    {
        var account = await AddAccountAsync(Alice);

        var result = await HandleMoreAsync(Alice, account.Id, "nonsense");

        Assert.IsType<InvalidInput>(result.Result);
    }

    private Guid MemberOf(Account account) =>
        _db.Workspaces.Where(workspace => workspace.Id == account.WorkspaceId).SelectMany(workspace => workspace.Members).Single().UserId;

    private Task<ListTransactionsResponse?> ListAsync(Guid userId, Guid accountId) =>
        new ListTransactionsHandler(_db, new FixedTime(Today))
            .HandleAsync(userId, accountId, "UTC", TestContext.Current.CancellationToken);

    private Task<Results<Ok<ListMoreTransactionsResponse>, NotFound, InvalidInput>> HandleMoreAsync(
        Guid userId, Guid accountId, string? after) =>
        new ListMoreTransactionsHandler(_db).HandleAsync(userId, accountId, after, TestContext.Current.CancellationToken);

    private async Task<ListMoreTransactionsResponse> MoreAsync(Guid userId, Guid accountId, string? after) =>
        Assert.IsType<Ok<ListMoreTransactionsResponse>>((await HandleMoreAsync(userId, accountId, after)).Result).Value!;

    private async Task<Account> AddAccountAsync(Guid member)
    {
        var workspace = new Workspace();
        workspace.Members.Add(new WorkspaceMember { UserId = member });
        _db.Workspaces.Add(workspace);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);

        var account = new Account { WorkspaceId = workspace.Id, Name = "Checking", Type = AccountType.Checking, Currency = "EUR" };
        _db.Accounts.Add(account);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return account;
    }

    /// <summary>Adds transactions up to today, two a day, and notes their titles in the order of the list.</summary>
    private async Task AddPastAsync(Account account, int count)
    {
        for (var i = 0; i < count; i++)
        {
            var title = $"Past {i}";
            await AddAsync(account, title, Today.AddDays(-(i / 2)), createdAt: DateTimeOffset.UnixEpoch.AddMinutes(count - i));
            _past.Add(title);
        }
    }

    private async Task AddAsync(
        Account account,
        string? title,
        DateOnly date,
        TransactionType type = TransactionType.Ordinary,
        DateTimeOffset? createdAt = null,
        Guid? recurringTransactionId = null)
    {
        account.Transactions.Add(new Transaction
        {
            RecurringTransactionId = recurringTransactionId,
            Type = type,
            Date = date,
            Amount = 1,
            Currency = account.Currency,
            Title = title,
            CreatedAt = createdAt ?? DateTimeOffset.UnixEpoch,
            TimeZone = "UTC",
        });
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
    }

    private sealed class FixedTime(DateOnly today) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => new(today, new TimeOnly(12, 0), TimeSpan.Zero);
    }
}
