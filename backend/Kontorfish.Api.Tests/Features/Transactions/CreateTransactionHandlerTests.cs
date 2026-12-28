using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Kontorfish.Api.Common.Workspaces;
using Kontorfish.Api.Features.Transactions.CreateTransaction;
using Kontorfish.Api.Tests.Testing;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Kontorfish.Api.Tests.Features.Transactions;

public sealed class CreateTransactionHandlerTests : IDisposable
{
    private static readonly Guid Alice = Guid.NewGuid();

    private static readonly CreateTransactionRequest BeforeStart = new(-350, new DateOnly(2026, 11, 30), "Coffee", "UTC");

    private readonly KontorfishDbContext _db = InMemoryDatabase.Create();

    public void Dispose() => _db.Dispose();

    [Fact]
    public async Task Warns_about_a_transaction_before_the_starting_balance_and_saves_nothing()
    {
        var account = await AddAccountAsync(Alice, start: new DateOnly(2026, 12, 1));

        var result = await HandleAsync(Alice, account.Id, BeforeStart);

        var warning = Assert.Single(Assert.IsType<InvalidInput>(result.Result).Errors);
        Assert.Equal(("date.beforeStart", new DateOnly(2026, 12, 1)), (warning.Code, warning.Params["start"]));
        Assert.Single(_db.Transactions);
    }

    [Fact]
    public async Task Saves_it_once_the_User_has_accepted_it()
    {
        var account = await AddAccountAsync(Alice, start: new DateOnly(2026, 12, 1));

        var result = await HandleAsync(Alice, account.Id, BeforeStart with { AcceptBeforeStart = true });

        Assert.IsType<Created<CreateTransactionResponse>>(result.Result);
        Assert.Equal(2, _db.Transactions.Count());
    }

    [Fact]
    public async Task Reports_invalid_input_without_the_warning()
    {
        var account = await AddAccountAsync(Alice, start: new DateOnly(2026, 12, 1));

        var result = await HandleAsync(Alice, account.Id, BeforeStart with { Title = "" });

        Assert.Equal(["title.missing"], Assert.IsType<InvalidInput>(result.Result).Errors.Select(error => error.Code));
    }

    [Fact]
    public async Task Answers_not_found_for_an_Account_in_another_Users_Workspace()
    {
        var account = await AddAccountAsync(Guid.NewGuid(), start: null);

        Assert.IsType<NotFound>((await HandleAsync(Alice, account.Id, BeforeStart)).Result);
        Assert.Empty(_db.Transactions);
    }

    [Fact]
    public async Task Adds_the_other_side_of_a_transfer_with_the_opposite_amount()
    {
        var account = await AddAccountAsync(Alice, start: null);
        var savings = await AddSiblingAsync(account, "EUR", start: null);

        var result = await HandleAsync(Alice, account.Id, BeforeStart with { OtherAccountId = savings.Id, Description = "To go" });

        var id = Assert.IsType<Created<CreateTransactionResponse>>(result.Result).Value!.Id;
        var side = _db.Transactions.Single(t => t.AccountId == account.Id);
        var other = _db.Transactions.Single(t => t.AccountId == savings.Id);
        Assert.Equal((id, other.Id, side.Id), (side.Id, side.OtherSideId!.Value, other.OtherSideId!.Value));
        Assert.Equal((-350, 350), (side.Amount, other.Amount));
        Assert.All(
            [side, other],
            t => Assert.Equal(
                (TransactionType.Ordinary, new DateOnly(2026, 11, 30), "Coffee", null, "To go", "EUR", "UTC"),
                (t.Type, t.Date, t.Title, t.Payee, t.Description, t.Currency, t.TimeZone)));
    }

    [Fact]
    public async Task Rejects_an_other_Account_that_Alice_cant_reach_or_that_money_cant_move_to()
    {
        var account = await AddAccountAsync(Alice, start: null);
        var others = await AddAccountAsync(Guid.NewGuid(), start: null);
        var inBusiness = await AddAccountAsync(Alice, start: null);
        var inYen = await AddSiblingAsync(account, "JPY", start: null);

        foreach (var (other, code) in (ValueTuple<Guid, string>[])[
            (account.Id, "otherAccount.same"),
            (others.Id, "otherAccount.unknown"),
            (Guid.NewGuid(), "otherAccount.unknown"),
            (inBusiness.Id, "otherAccount.otherWorkspace"),
            (inYen.Id, "otherAccount.otherCurrency")])
        {
            var result = await HandleAsync(Alice, account.Id, BeforeStart with { OtherAccountId = other });

            var error = Assert.Single(Assert.IsType<InvalidInput>(result.Result).Errors);
            Assert.Equal(("#/otherAccountId", code), (error.Pointer, error.Code));
        }

        Assert.Empty(_db.Transactions);
    }

    [Fact]
    public async Task Rejects_a_payee_together_with_an_other_Account()
    {
        var account = await AddAccountAsync(Alice, start: null);
        var savings = await AddSiblingAsync(account, "EUR", start: null);

        var result = await HandleAsync(Alice, account.Id, BeforeStart with { OtherAccountId = savings.Id, PayeeName = "Bank", Title = "" });

        Assert.Equal(
            ["title.missing", "payee.withOtherAccount"],
            Assert.IsType<InvalidInput>(result.Result).Errors.Select(error => error.Code));
    }

    [Fact]
    public async Task Warns_about_every_Account_of_a_transfer_that_starts_later()
    {
        var account = await AddAccountAsync(Alice, start: new DateOnly(2026, 12, 1));
        var savings = await AddSiblingAsync(account, "EUR", start: new DateOnly(2026, 12, 2));

        var result = await HandleAsync(Alice, account.Id, BeforeStart with { OtherAccountId = savings.Id });

        Assert.Equal(
            [("Checking", new DateOnly(2026, 12, 1)), ("EUR", new DateOnly(2026, 12, 2))],
            Assert.IsType<InvalidInput>(result.Result).Errors.Select(error => ((string)error.Params["account"], (DateOnly)error.Params["start"])));
    }

    private Task<Results<Created<CreateTransactionResponse>, InvalidInput, NotFound>> HandleAsync(
        Guid userId, Guid accountId, CreateTransactionRequest request) =>
        new CreateTransactionHandler(_db, TimeProvider.System)
            .HandleAsync(userId, accountId, request, TestContext.Current.CancellationToken);

    private async Task<Account> AddAccountAsync(Guid member, DateOnly? start)
    {
        var workspace = new Workspace();
        workspace.Members.Add(new WorkspaceMember { UserId = member });
        _db.Workspaces.Add(workspace);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return await AddAccountAsync(workspace.Id, "Checking", "EUR", start);
    }

    /// <summary>Another Account in the same Workspace, named after its currency.</summary>
    private Task<Account> AddSiblingAsync(Account account, string currency, DateOnly? start) =>
        AddAccountAsync(account.WorkspaceId, currency, currency, start);

    private async Task<Account> AddAccountAsync(Guid workspaceId, string name, string currency, DateOnly? start)
    {
        var account = new Account { WorkspaceId = workspaceId, Name = name, Type = AccountType.Checking, Currency = currency };
        if (start is { } date)
        {
            account.Transactions.Add(new Transaction
            {
                Type = TransactionType.Opening,
                Date = date,
                Amount = 10_000,
                Currency = "EUR",
                CreatedAt = DateTimeOffset.UnixEpoch,
                TimeZone = "UTC",
            });
        }

        _db.Accounts.Add(account);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return account;
    }
}
