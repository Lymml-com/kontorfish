using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Workspaces;
using Kontorfish.Api.Features.Transactions.GetStartingBalance;
using Kontorfish.Api.Tests.Testing;

namespace Kontorfish.Api.Tests.Features.Transactions;

public sealed class GetStartingBalanceHandlerTests : IDisposable
{
    private static readonly Guid Alice = Guid.NewGuid();

    private readonly KontorfishDbContext _db = InMemoryDatabase.Create();

    public void Dispose() => _db.Dispose();

    [Fact]
    public async Task Returns_the_opening_transaction_with_its_Account()
    {
        var account = await AddAccountAsync(Alice);
        await AddTransactionAsync(account, TransactionType.Ordinary, -1250);
        await AddTransactionAsync(account, TransactionType.Opening, 10_000);

        var response = await HandleAsync(Alice, account.Id);

        Assert.Equal(
            new GetStartingBalanceResponse(
                new GetStartingBalanceAccount(account.Id, "Checking", "EUR"), 10_000, new DateOnly(2026, 12, 1), 0),
            response);
    }

    [Fact]
    public async Task Returns_nothing_for_an_Account_without_one()
    {
        var account = await AddAccountAsync(Alice);
        await AddTransactionAsync(account, TransactionType.Ordinary, -1250);

        Assert.Null(await HandleAsync(Alice, account.Id));
    }

    [Fact]
    public async Task Returns_nothing_for_an_Account_in_another_Users_Workspace()
    {
        var account = await AddAccountAsync(Guid.NewGuid());
        await AddTransactionAsync(account, TransactionType.Opening, 10_000);

        Assert.Null(await HandleAsync(Alice, account.Id));
    }

    private Task<GetStartingBalanceResponse?> HandleAsync(Guid userId, Guid accountId) =>
        new GetStartingBalanceHandler(_db).HandleAsync(userId, accountId, TestContext.Current.CancellationToken);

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

    private async Task AddTransactionAsync(Account account, TransactionType type, long amount)
    {
        account.Transactions.Add(new Transaction
        {
            Type = type,
            Date = new DateOnly(2026, 12, 1),
            Amount = amount,
            Currency = account.Currency,
            Title = type == TransactionType.Opening ? null : "Groceries",
            CreatedAt = DateTimeOffset.UnixEpoch,
            TimeZone = "Europe/Berlin",
        });
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
    }
}
