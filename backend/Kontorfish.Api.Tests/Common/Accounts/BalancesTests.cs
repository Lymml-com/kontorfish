using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Workspaces;
using Kontorfish.Api.Tests.Testing;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Tests.Common.Accounts;

public sealed class BalancesTests : IDisposable
{
    private static readonly DateOnly Today = new(2026, 12, 23);

    private readonly KontorfishDbContext _db = InMemoryDatabase.Create();

    public void Dispose() => _db.Dispose();

    [Fact]
    public async Task The_balance_counts_today_and_the_projected_balance_counts_tomorrow_too()
    {
        var account = await AddAccountAsync((Today.AddDays(-1), 100), (Today, 20), (Today.AddDays(1), 3));

        var found = await WithBalancesAsync(account);

        Assert.Equal(120, found.Balance);
        Assert.Equal(123, found.ProjectedBalance);
    }

    [Fact]
    public async Task Without_upcoming_transactions_there_is_no_projected_balance()
    {
        var account = await AddAccountAsync((Today.AddDays(-1), 100), (Today, -20));

        var found = await WithBalancesAsync(account);

        Assert.Equal(80, found.Balance);
        Assert.Null(found.ProjectedBalance);
    }

    [Fact]
    public async Task A_projected_balance_of_zero_is_still_a_projected_balance()
    {
        var account = await AddAccountAsync((Today, 50), (Today.AddDays(1), -50));

        var found = await WithBalancesAsync(account);

        Assert.Equal(50, found.Balance);
        Assert.Equal(0, found.ProjectedBalance);
    }

    [Fact]
    public async Task Only_upcoming_transactions_leave_a_balance_of_zero()
    {
        var account = await AddAccountAsync((Today.AddDays(2), 7));

        var found = await WithBalancesAsync(account);

        Assert.Equal(0, found.Balance);
        Assert.Equal(7, found.ProjectedBalance);
    }

    [Theory]
    [InlineData(-1, false)]
    [InlineData(0, false)]
    [InlineData(1, true)]
    public void A_transaction_is_upcoming_only_after_today(int days, bool upcoming) =>
        Assert.Equal(upcoming, Balances.IsUpcoming(Today.AddDays(days), Today));

    private Task<AccountWithBalance> WithBalancesAsync(Account account) =>
        _db.Accounts.Where(found => found.Id == account.Id).WithBalances(Today).SingleAsync(TestContext.Current.CancellationToken);

    private async Task<Account> AddAccountAsync(params (DateOnly Date, long Amount)[] transactions)
    {
        var workspace = new Workspace();
        _db.Workspaces.Add(workspace);
        var account = new Account { WorkspaceId = workspace.Id, Name = "Checking", Type = AccountType.Checking, Currency = "EUR" };
        foreach (var (date, amount) in transactions)
        {
            account.Transactions.Add(new Transaction
            {
                Type = TransactionType.Ordinary,
                Date = date,
                Amount = amount,
                Currency = "EUR",
                Title = "Something",
                CreatedAt = DateTimeOffset.UnixEpoch,
                TimeZone = "UTC",
            });
        }

        _db.Accounts.Add(account);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return account;
    }
}
