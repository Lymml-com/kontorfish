using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Workspaces;
using Kontorfish.Api.Features.Accounts.ListAccounts;
using Kontorfish.Api.Tests.Testing;

namespace Kontorfish.Api.Tests.Features.Accounts;

public sealed class ListAccountsHandlerTests : IDisposable
{
    private static readonly Guid Alice = Guid.NewGuid();

    /// <summary>Late on 23 December in UTC, already 24 December in Kiribati (UTC+14).</summary>
    private static readonly DateTimeOffset Now = new(2026, 12, 23, 23, 0, 0, TimeSpan.Zero);

    private readonly KontorfishDbContext _db = InMemoryDatabase.Create();

    public void Dispose() => _db.Dispose();

    [Fact]
    public async Task Lists_the_Accounts_of_the_Users_Workspace_by_name_regardless_of_case()
    {
        var workspace = await AddWorkspaceAsync(Alice);
        var savings = await AddAccountAsync(workspace, "savings");
        var cash = await AddAccountAsync(workspace, "Cash");
        await AddAccountAsync(await AddWorkspaceAsync(Guid.NewGuid()), "Bob's");

        var response = await HandleAsync(Alice, null, "UTC");

        Assert.NotNull(response);
        Assert.Equal([cash.Id, savings.Id], response.Accounts.Select(account => account.Id));
    }

    [Fact]
    public async Task Counts_the_balances_for_the_day_it_is_in_the_Users_time_zone()
    {
        var workspace = await AddWorkspaceAsync(Alice);
        var account = await AddAccountAsync(workspace, "Checking", (new DateOnly(2026, 12, 23), 100), (new DateOnly(2026, 12, 24), 5));

        var inUtc = (await HandleAsync(Alice, null, "UTC"))!.Accounts.Single();
        var inKiribati = (await HandleAsync(Alice, null, "Pacific/Kiritimati"))!.Accounts.Single();

        Assert.Equal(new ListedAccount(account.Id, "Checking", AccountType.Checking, "EUR", 100, 105), inUtc);
        Assert.Equal(new ListedAccount(account.Id, "Checking", AccountType.Checking, "EUR", 105, null), inKiribati);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("Not/AZone")]
    public async Task Counts_in_UTC_without_a_known_time_zone(string? timeZone)
    {
        var workspace = await AddWorkspaceAsync(Alice);
        await AddAccountAsync(workspace, "Checking", (new DateOnly(2026, 12, 24), 5));

        var account = (await HandleAsync(Alice, null, timeZone))!.Accounts.Single();

        Assert.Equal(0, account.Balance);
        Assert.Equal(5, account.ProjectedBalance);
    }

    [Fact]
    public async Task Returns_nothing_for_another_Users_Workspace()
    {
        var workspace = await AddWorkspaceAsync(Guid.NewGuid());
        await AddAccountAsync(workspace, "Checking");

        Assert.Null(await HandleAsync(Alice, workspace, "UTC"));
    }

    [Fact]
    public async Task Needs_the_Workspace_named_if_the_User_has_several()
    {
        var first = await AddWorkspaceAsync(Alice);
        var second = await AddWorkspaceAsync(Alice);
        var account = await AddAccountAsync(second, "Checking");
        await AddAccountAsync(first, "Other");

        Assert.Null(await HandleAsync(Alice, null, "UTC"));
        Assert.Equal([account.Id], (await HandleAsync(Alice, second, "UTC"))!.Accounts.Select(listed => listed.Id));
    }

    private Task<ListAccountsResponse?> HandleAsync(Guid userId, Guid? workspaceId, string? timeZone) =>
        new ListAccountsHandler(_db, new FixedTime(Now))
            .HandleAsync(userId, workspaceId, timeZone, TestContext.Current.CancellationToken);

    private async Task<Guid> AddWorkspaceAsync(Guid member)
    {
        var workspace = new Workspace();
        workspace.Members.Add(new WorkspaceMember { UserId = member });
        _db.Workspaces.Add(workspace);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return workspace.Id;
    }

    private async Task<Account> AddAccountAsync(Guid workspaceId, string name, params (DateOnly Date, long Amount)[] transactions)
    {
        var account = new Account { WorkspaceId = workspaceId, Name = name, Type = AccountType.Checking, Currency = "EUR" };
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

    private sealed class FixedTime(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }
}
