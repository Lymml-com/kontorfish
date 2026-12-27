using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Kontorfish.Api.Common.Workspaces;
using Kontorfish.Api.Features.Transactions.EditStartingBalance;
using Kontorfish.Api.Tests.Testing;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Kontorfish.Api.Tests.Features.Transactions;

/// <summary>
/// What the handler finds before it saves. Saving itself uses <c>ExecuteUpdate</c>, which only the integration tests can
/// run.
/// </summary>
public sealed class EditStartingBalanceHandlerTests : IDisposable
{
    private static readonly Guid Alice = Guid.NewGuid();

    private readonly KontorfishDbContext _db = InMemoryDatabase.Create();

    public void Dispose() => _db.Dispose();

    [Fact]
    public async Task Warns_about_a_move_past_transactions_that_were_not_before_it_already()
    {
        var account = await AddAccountAsync(Alice);
        await AddAsync(account, TransactionType.Opening, new DateOnly(2026, 11, 1));
        await AddAsync(account, TransactionType.Ordinary, new DateOnly(2026, 11, 15));

        var result = await HandleAsync(Alice, account.Id, new DateOnly(2026, 12, 1));

        var warning = Assert.Single(Assert.IsType<InvalidInput>(result.Result).Errors);
        Assert.Equal(("date.beforeStart", new DateOnly(2026, 12, 1)), (warning.Code, warning.Params["start"]));
    }

    [Fact]
    public async Task Reports_invalid_input_without_the_warning()
    {
        var account = await AddAccountAsync(Alice);
        await AddAsync(account, TransactionType.Opening, new DateOnly(2026, 11, 1));
        await AddAsync(account, TransactionType.Ordinary, new DateOnly(2026, 11, 15));

        var result = await HandleAsync(Alice, account.Id, new DateOnly(2026, 12, 1), amount: 0);

        Assert.Equal(["amount.zero"], Assert.IsType<InvalidInput>(result.Result).Errors.Select(error => error.Code));
    }

    [Fact]
    public async Task Rejects_an_outdated_version_before_checking_the_input()
    {
        var account = await AddAccountAsync(Alice);
        await AddAsync(account, TransactionType.Opening, new DateOnly(2026, 11, 1));

        var result = await HandleAsync(Alice, account.Id, new DateOnly(2026, 12, 1), amount: 0, version: 1);

        Assert.IsType<Conflict>(result.Result);
    }

    [Fact]
    public async Task Answers_not_found_for_an_Account_in_another_Users_Workspace()
    {
        var account = await AddAccountAsync(Guid.NewGuid());
        await AddAsync(account, TransactionType.Opening, new DateOnly(2026, 11, 1));

        Assert.IsType<NotFound>((await HandleAsync(Alice, account.Id, new DateOnly(2026, 12, 1))).Result);
    }

    private Task<Results<NoContent, InvalidInput, NotFound, Conflict>> HandleAsync(
        Guid userId, Guid accountId, DateOnly date, long amount = 10_000, uint version = 0) =>
        new EditStartingBalanceHandler(_db, TimeProvider.System).HandleAsync(
            userId, accountId, new EditStartingBalanceRequest(version, amount, date, "UTC"), TestContext.Current.CancellationToken);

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
