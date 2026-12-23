using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Workspaces;
using Kontorfish.Api.Features.Transactions.GetTransaction;
using Kontorfish.Api.Tests.Testing;

namespace Kontorfish.Api.Tests.Features.Transactions;

public sealed class GetTransactionHandlerTests : IDisposable
{
    private static readonly Guid Alice = Guid.NewGuid();

    private readonly KontorfishDbContext _db = InMemoryDatabase.Create();

    public void Dispose() => _db.Dispose();

    [Fact]
    public async Task Returns_an_expense_with_its_Account()
    {
        var account = await AddAccountAsync(Alice);
        var expense = await AddTransactionAsync(account, TransactionType.Ordinary, "Groceries", "Corner shop", "For the party");

        var response = await HandleAsync(Alice, expense.Id);

        Assert.Equal(
            new GetTransactionResponse(
                expense.Id,
                new GetTransactionAccount(account.Id, "Checking", "EUR"),
                -1250,
                new DateOnly(2026, 12, 1),
                "Groceries",
                "Corner shop",
                "For the party"),
            response);
    }

    [Fact]
    public async Task Returns_nothing_for_a_transaction_in_another_Users_Workspace()
    {
        var account = await AddAccountAsync(Guid.NewGuid());
        var expense = await AddTransactionAsync(account, TransactionType.Ordinary, "Groceries");

        Assert.Null(await HandleAsync(Alice, expense.Id));
    }

    [Fact]
    public async Task Returns_nothing_for_an_opening_transaction()
    {
        var account = await AddAccountAsync(Alice);
        var opening = await AddTransactionAsync(account, TransactionType.Opening, title: null);

        Assert.Null(await HandleAsync(Alice, opening.Id));
    }

    [Fact]
    public async Task Returns_nothing_for_an_unknown_ID()
    {
        var account = await AddAccountAsync(Alice);
        await AddTransactionAsync(account, TransactionType.Ordinary, "Groceries");

        Assert.Null(await HandleAsync(Alice, Guid.NewGuid()));
    }

    private Task<GetTransactionResponse?> HandleAsync(Guid userId, Guid transactionId) =>
        new GetTransactionHandler(_db).HandleAsync(userId, transactionId, TestContext.Current.CancellationToken);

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

    private async Task<Transaction> AddTransactionAsync(
        Account account, TransactionType type, string? title, string? payee = null, string? description = null)
    {
        var transaction = new Transaction
        {
            Type = type,
            Date = new DateOnly(2026, 12, 1),
            Amount = -1250,
            Currency = account.Currency,
            Title = title,
            Payee = payee,
            Description = description,
            CreatedAt = DateTimeOffset.UnixEpoch,
            TimeZone = "Europe/Berlin",
        };
        account.Transactions.Add(transaction);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return transaction;
    }
}
