using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Kontorfish.Api.Common.Workspaces;
using Kontorfish.Api.Features.Transactions.EditTransaction;
using Kontorfish.Api.Tests.Testing;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Kontorfish.Api.Tests.Features.Transactions;

/// <summary>
/// What the handler finds before it saves. Saving itself uses <c>ExecuteUpdate</c>, which only the integration tests can
/// run.
/// </summary>
public sealed class EditTransactionHandlerTests : IDisposable
{
    private static readonly Guid Alice = Guid.NewGuid();

    private readonly KontorfishDbContext _db = InMemoryDatabase.Create();

    public void Dispose() => _db.Dispose();

    [Fact]
    public async Task Rejects_an_Account_in_another_Workspace_or_currency_or_one_that_Alice_cant_reach()
    {
        var workspace = await AddWorkspaceAsync(Alice);
        var account = await AddAccountAsync(workspace, "EUR");
        var expense = await AddExpenseAsync(account);
        var inYen = await AddAccountAsync(workspace, "JPY");
        var inBusiness = await AddAccountAsync(await AddWorkspaceAsync(Alice), "EUR");
        var others = await AddAccountAsync(await AddWorkspaceAsync(Guid.NewGuid()), "EUR");

        foreach (var (target, code) in (ValueTuple<Guid, string>[])[
            (others.Id, "account.unknown"),
            (Guid.NewGuid(), "account.unknown"),
            (inYen.Id, "account.otherCurrency"),
            (inBusiness.Id, "account.otherWorkspace")])
        {
            var result = await HandleAsync(Alice, expense.Id, target);

            var invalid = Assert.IsType<InvalidInput>(result.Result);
            Assert.Equal([("#/accountId", code)], invalid.Errors.Select(error => (error.Pointer, error.Code)));
        }
    }

    [Fact]
    public async Task Finds_no_transaction_in_another_Users_Workspace_whatever_the_Account()
    {
        var others = await AddAccountAsync(await AddWorkspaceAsync(Guid.NewGuid()), "EUR");
        var expense = await AddExpenseAsync(others);
        var own = await AddAccountAsync(await AddWorkspaceAsync(Alice), "EUR");

        Assert.IsType<NotFound>((await HandleAsync(Alice, expense.Id, own.Id)).Result);
    }

    [Fact]
    public async Task Finds_no_opening_transaction_to_move()
    {
        var workspace = await AddWorkspaceAsync(Alice);
        var account = await AddAccountAsync(workspace, "EUR");
        var opening = await AddExpenseAsync(account, TransactionType.Opening);
        var target = await AddAccountAsync(workspace, "EUR");

        Assert.IsType<NotFound>((await HandleAsync(Alice, opening.Id, target.Id)).Result);
    }

    private Task<Results<NoContent, InvalidInput, NotFound>> HandleAsync(Guid userId, Guid transactionId, Guid accountId) =>
        new EditTransactionHandler(_db, TimeProvider.System).HandleAsync(
            userId,
            transactionId,
            new EditTransactionRequest(accountId, -350, new DateOnly(2026, 12, 1), "Coffee", "UTC"),
            TestContext.Current.CancellationToken);

    private async Task<Workspace> AddWorkspaceAsync(Guid member)
    {
        var workspace = new Workspace();
        workspace.Members.Add(new WorkspaceMember { UserId = member });
        _db.Workspaces.Add(workspace);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return workspace;
    }

    private async Task<Account> AddAccountAsync(Workspace workspace, string currency)
    {
        var account = new Account { WorkspaceId = workspace.Id, Name = currency, Type = AccountType.Cash, Currency = currency };
        _db.Accounts.Add(account);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return account;
    }

    private async Task<Transaction> AddExpenseAsync(Account account, TransactionType type = TransactionType.Ordinary)
    {
        var transaction = new Transaction
        {
            Type = type,
            Date = new DateOnly(2026, 12, 1),
            Amount = -1250,
            Currency = account.Currency,
            Title = type == TransactionType.Ordinary ? "Groceries" : null,
            CreatedAt = DateTimeOffset.UnixEpoch,
            TimeZone = "Europe/Berlin",
        };
        account.Transactions.Add(transaction);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return transaction;
    }
}
