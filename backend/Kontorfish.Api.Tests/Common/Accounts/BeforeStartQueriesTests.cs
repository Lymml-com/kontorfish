using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Workspaces;
using Kontorfish.Api.Tests.Testing;

namespace Kontorfish.Api.Tests.Common.Accounts;

public sealed class BeforeStartQueriesTests : IDisposable
{
    private static readonly Guid Alice = Guid.NewGuid();

    private readonly KontorfishDbContext _db = InMemoryDatabase.Create();

    public void Dispose() => _db.Dispose();

    [Fact]
    public async Task Finds_the_day_of_the_opening_transaction_of_the_Account()
    {
        var account = await AddAccountAsync(Alice);
        var other = await AddAccountAsync(Alice);
        await AddAsync(account, TransactionType.Ordinary, new DateOnly(2026, 10, 1));
        await AddAsync(account, TransactionType.Opening, new DateOnly(2026, 11, 1));
        await AddAsync(other, TransactionType.Opening, new DateOnly(2026, 12, 1));

        Assert.Equal(new DateOnly(2026, 11, 1), await _db.StartOfAsync(Alice, account.Id, TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task Finds_no_start_for_an_Account_without_one_or_out_of_reach()
    {
        var without = await AddAccountAsync(Alice);
        await AddAsync(without, TransactionType.Ordinary, new DateOnly(2026, 10, 1));
        var others = await AddAccountAsync(Guid.NewGuid());
        await AddAsync(others, TransactionType.Opening, new DateOnly(2026, 11, 1));

        Assert.Null(await _db.StartOfAsync(Alice, without.Id, TestContext.Current.CancellationToken));
        Assert.Null(await _db.StartOfAsync(Alice, others.Id, TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task Finds_the_latest_day_of_an_expense_or_income_of_the_Account_before_a_day()
    {
        var account = await AddAccountAsync(Alice);
        var other = await AddAccountAsync(Alice);
        await AddAsync(account, TransactionType.Ordinary, new DateOnly(2026, 10, 1));
        await AddAsync(account, TransactionType.Ordinary, new DateOnly(2026, 10, 15));
        await AddAsync(account, TransactionType.Ordinary, new DateOnly(2026, 11, 1));
        await AddAsync(account, TransactionType.Opening, new DateOnly(2026, 10, 20));
        await AddAsync(other, TransactionType.Ordinary, new DateOnly(2026, 10, 31));

        var latest = await _db.LatestBeforeAsync(Alice, account.Id, new DateOnly(2026, 11, 1), TestContext.Current.CancellationToken);

        Assert.Equal(new DateOnly(2026, 10, 15), latest);
    }

    [Fact]
    public async Task Finds_no_day_before_when_there_is_none_or_it_is_out_of_reach()
    {
        var account = await AddAccountAsync(Alice);
        await AddAsync(account, TransactionType.Ordinary, new DateOnly(2026, 11, 1));
        var others = await AddAccountAsync(Guid.NewGuid());
        await AddAsync(others, TransactionType.Ordinary, new DateOnly(2026, 10, 1));
        var day = new DateOnly(2026, 11, 1);

        Assert.Null(await _db.LatestBeforeAsync(Alice, account.Id, day, TestContext.Current.CancellationToken));
        Assert.Null(await _db.LatestBeforeAsync(Alice, others.Id, day, TestContext.Current.CancellationToken));
    }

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

    private async Task AddAsync(Account account, TransactionType type, DateOnly date)
    {
        account.Transactions.Add(new Transaction
        {
            Type = type,
            Date = date,
            Amount = 100,
            Currency = account.Currency,
            Title = type == TransactionType.Opening ? null : "Groceries",
            CreatedAt = DateTimeOffset.UnixEpoch,
            TimeZone = "UTC",
        });
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
    }
}
