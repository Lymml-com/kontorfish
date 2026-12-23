using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Kontorfish.Api.Common.Workspaces;
using Kontorfish.Api.Features.Transactions.AddStartingBalance;
using Kontorfish.Api.Tests.Testing;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Tests.Features.Transactions;

public sealed class AddStartingBalanceHandlerTests : IDisposable
{
    private static readonly Guid Alice = Guid.NewGuid();

    private static readonly AddStartingBalanceRequest Valid = new(-5_000, new DateOnly(2026, 11, 1), "Europe/Berlin");

    private readonly KontorfishDbContext _db = InMemoryDatabase.Create();

    public void Dispose() => _db.Dispose();

    [Fact]
    public async Task Adds_an_opening_transaction_with_the_time_zone_it_was_entered_in()
    {
        var account = await AddAccountAsync(Alice);

        var result = await HandleAsync(Alice, account.Id, Valid);

        Assert.IsType<Created>(result.Result);
        var added = await _db.Transactions.SingleAsync(TestContext.Current.CancellationToken);
        Assert.Equal(
            (TransactionType.Opening, -5_000, new DateOnly(2026, 11, 1), "EUR", "Europe/Berlin", null),
            (added.Type, added.Amount, added.Date, added.Currency, added.TimeZone, added.Title));
    }

    [Fact]
    public async Task Rejects_invalid_input_and_adds_nothing()
    {
        var account = await AddAccountAsync(Alice);

        var result = await HandleAsync(Alice, account.Id, Valid with { Amount = 0 });

        Assert.IsType<InvalidInput>(result.Result);
        Assert.Empty(_db.Transactions);
    }

    [Fact]
    public async Task Answers_not_found_for_an_Account_in_another_Users_Workspace_before_reading_the_input()
    {
        var account = await AddAccountAsync(Guid.NewGuid());

        var result = await HandleAsync(Alice, account.Id, Valid with { Amount = 0 });

        Assert.IsType<NotFound>(result.Result);
        Assert.Empty(_db.Transactions);
    }

    private Task<Results<Created, InvalidInput, NotFound>> HandleAsync(
        Guid userId, Guid accountId, AddStartingBalanceRequest request) =>
        new AddStartingBalanceHandler(_db, TimeProvider.System)
            .HandleAsync(userId, accountId, request, TestContext.Current.CancellationToken);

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
}
