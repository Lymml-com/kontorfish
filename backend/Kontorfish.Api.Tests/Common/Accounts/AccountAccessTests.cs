using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Workspaces;
using Kontorfish.Api.Tests.Testing;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Tests.Common.Accounts;

public sealed class AccountAccessTests : IDisposable
{
    private static readonly Guid Alice = Guid.NewGuid();
    private static readonly Guid Bob = Guid.NewGuid();

    private readonly KontorfishDbContext _db = InMemoryDatabase.Create();

    public void Dispose() => _db.Dispose();

    [Fact]
    public async Task A_User_reaches_the_Accounts_of_every_Workspace_they_are_a_member_of()
    {
        var home = await AddAccountAsync(await AddWorkspaceAsync(Alice), "Home");
        var club = await AddAccountAsync(await AddWorkspaceAsync(Alice, Bob), "Club");
        await AddAccountAsync(await AddWorkspaceAsync(Bob), "Bob's");

        var names = await _db.AccountsOf(Alice).Select(account => account.Name).ToListAsync(TestContext.Current.CancellationToken);

        Assert.Equal(["Club", "Home"], names.Order());
        Assert.Contains(club.Id, await _db.AccountsOf(Bob).Select(a => a.Id).ToListAsync(TestContext.Current.CancellationToken));
        Assert.DoesNotContain(home.Id, await _db.AccountsOf(Bob).Select(a => a.Id).ToListAsync(TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task A_User_without_a_Workspace_reaches_no_Account()
    {
        await AddAccountAsync(await AddWorkspaceAsync(Alice), "Home");

        Assert.Empty(await _db.AccountsOf(Guid.NewGuid()).ToListAsync(TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task A_User_reaches_the_transactions_of_all_types_or_the_one_asked_for_in_their_Accounts_only()
    {
        var home = await AddAccountAsync(await AddWorkspaceAsync(Alice), "Home");
        var bobs = await AddAccountAsync(await AddWorkspaceAsync(Bob), "Bob's");
        var opening = await AddTransactionAsync(home, TransactionType.Opening);
        var groceries = await AddTransactionAsync(home, TransactionType.Ordinary);
        await AddTransactionAsync(bobs, TransactionType.Ordinary);
        await AddTransactionAsync(bobs, TransactionType.Opening);

        var all = await IdsAsync(_db.TransactionsOf(Alice));
        var ordinary = await IdsAsync(_db.TransactionsOf(Alice, TransactionType.Ordinary));
        var openings = await IdsAsync(_db.TransactionsOf(Alice, TransactionType.Opening));

        Assert.Equal(new[] { opening.Id, groceries.Id }.Order(), all.Order());
        Assert.Equal([groceries.Id], ordinary);
        Assert.Equal([opening.Id], openings);
    }

    [Fact]
    public async Task A_User_without_a_Workspace_reaches_no_transaction()
    {
        var home = await AddAccountAsync(await AddWorkspaceAsync(Alice), "Home");
        await AddTransactionAsync(home, TransactionType.Ordinary);

        Assert.Empty(await IdsAsync(_db.TransactionsOf(Guid.NewGuid(), TransactionType.Ordinary)));
    }

    private static Task<List<Guid>> IdsAsync(IQueryable<Transaction> transactions) =>
        transactions.Select(transaction => transaction.Id).ToListAsync(TestContext.Current.CancellationToken);

    private async Task<Workspace> AddWorkspaceAsync(params Guid[] members)
    {
        var workspace = new Workspace();
        foreach (var member in members)
        {
            workspace.Members.Add(new WorkspaceMember { UserId = member });
        }

        _db.Workspaces.Add(workspace);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return workspace;
    }

    private async Task<Account> AddAccountAsync(Workspace workspace, string name)
    {
        var account = new Account { WorkspaceId = workspace.Id, Name = name, Type = AccountType.Checking, Currency = "EUR" };
        _db.Accounts.Add(account);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return account;
    }

    private async Task<Transaction> AddTransactionAsync(Account account, TransactionType type)
    {
        var transaction = new Transaction
        {
            Type = type,
            Date = new DateOnly(2026, 12, 1),
            Amount = -1250,
            Currency = account.Currency,
            Title = type == TransactionType.Opening ? null : "Groceries",
            CreatedAt = DateTimeOffset.UnixEpoch,
            TimeZone = "Europe/Berlin",
        };
        account.Transactions.Add(transaction);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return transaction;
    }
}
