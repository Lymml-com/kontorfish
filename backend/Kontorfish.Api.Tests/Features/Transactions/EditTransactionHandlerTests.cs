using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Kontorfish.Api.Common.Workspaces;
using Kontorfish.Api.Features.Transactions.EditTransaction;
using Kontorfish.Api.Tests.Testing;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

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
    public async Task Rejects_an_outdated_version_before_checking_the_input()
    {
        var account = await AddAccountAsync(await AddWorkspaceAsync(Alice), "EUR");
        var expense = await AddExpenseAsync(account);

        var result = await HandleAsync(Alice, expense.Id, Guid.NewGuid(), outdatedBy: 1);

        Assert.IsType<Conflict>(result.Result);
    }

    [Fact]
    public async Task Rejects_a_transfer_unless_the_version_is_outdated()
    {
        var workspace = await AddWorkspaceAsync(Alice);
        var account = await AddAccountAsync(workspace, "EUR");
        var side = await AddExpenseAsync(account);
        _db.AddOtherSide(side, (await AddAccountAsync(workspace, "EUR")).Id);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);

        foreach (var id in (Guid[])[side.Id, side.OtherSideId!.Value])
        {
            var rejected = await HandleAsync(Alice, id, account.Id);
            Assert.Equal(["transfer.notEditable"], Assert.IsType<InvalidInput>(rejected.Result).Errors.Select(error => error.Code));
            Assert.IsType<Conflict>((await HandleAsync(Alice, id, account.Id, outdatedBy: 1)).Result);
        }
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

    [Fact]
    public async Task Warns_about_a_new_date_before_the_starting_balance()
    {
        var account = await AddAccountAsync(await AddWorkspaceAsync(Alice), "EUR");
        await AddExpenseAsync(account, TransactionType.Opening);
        var expense = await AddExpenseAsync(account);

        var result = await HandleAsync(Alice, expense.Id, account.Id, new DateOnly(2026, 11, 30));

        var warning = Assert.Single(Assert.IsType<InvalidInput>(result.Result).Errors);
        Assert.Equal(("date.beforeStart", new DateOnly(2026, 12, 1)), (warning.Code, warning.Params["start"]));
    }

    [Fact]
    public async Task Warns_about_a_move_to_an_Account_that_starts_later()
    {
        var workspace = await AddWorkspaceAsync(Alice);
        var expense = await AddExpenseAsync(await AddAccountAsync(workspace, "EUR"));
        var target = await AddAccountAsync(workspace, "EUR");
        await AddExpenseAsync(target, TransactionType.Opening, new DateOnly(2026, 12, 2));

        var result = await HandleAsync(Alice, expense.Id, target.Id);

        var warning = Assert.Single(Assert.IsType<InvalidInput>(result.Result).Errors);
        Assert.Equal(("date.beforeStart", new DateOnly(2026, 12, 2)), (warning.Code, warning.Params["start"]));
    }

    [Fact]
    public async Task Reports_invalid_input_without_the_warning()
    {
        var account = await AddAccountAsync(await AddWorkspaceAsync(Alice), "EUR");
        await AddExpenseAsync(account, TransactionType.Opening);
        var expense = await AddExpenseAsync(account);

        var result = await HandleAsync(Alice, expense.Id, account.Id, new DateOnly(1899, 12, 31));

        Assert.Equal(["date.tooEarly"], Assert.IsType<InvalidInput>(result.Result).Errors.Select(error => error.Code));
    }

    private async Task<Results<NoContent, InvalidInput, NotFound, Conflict>> HandleAsync(
        Guid userId, Guid transactionId, Guid accountId, DateOnly? date = null, uint outdatedBy = 0) =>
        await new EditTransactionHandler(_db, TimeProvider.System).HandleAsync(
            userId,
            transactionId,
            new EditTransactionRequest(
                accountId,
                (await _db.Transactions.SingleAsync(t => t.Id == transactionId, TestContext.Current.CancellationToken)).Version + outdatedBy,
                -350,
                date ?? new DateOnly(2026, 12, 1),
                "Coffee",
                "UTC"),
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

    private async Task<Transaction> AddExpenseAsync(
        Account account, TransactionType type = TransactionType.Ordinary, DateOnly? date = null)
    {
        var transaction = new Transaction
        {
            Type = type,
            Date = date ?? new DateOnly(2026, 12, 1),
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
