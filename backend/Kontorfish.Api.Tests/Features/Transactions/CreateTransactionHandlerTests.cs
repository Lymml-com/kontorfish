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

    private Task<Results<Created<CreateTransactionResponse>, InvalidInput, NotFound>> HandleAsync(
        Guid userId, Guid accountId, CreateTransactionRequest request) =>
        new CreateTransactionHandler(_db, TimeProvider.System)
            .HandleAsync(userId, accountId, request, TestContext.Current.CancellationToken);

    private async Task<Account> AddAccountAsync(Guid member, DateOnly? start)
    {
        var workspace = new Workspace();
        workspace.Members.Add(new WorkspaceMember { UserId = member });
        _db.Workspaces.Add(workspace);
        var account = new Account { WorkspaceId = workspace.Id, Name = "Checking", Type = AccountType.Checking, Currency = "EUR" };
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

        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        _db.Accounts.Add(account);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return account;
    }
}
