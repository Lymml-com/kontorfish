using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Workspaces;
using Kontorfish.Api.Tests.Testing;

namespace Kontorfish.Api.Tests.Common.Accounts;

public sealed class AccountNameTakenTests : IDisposable
{
    private readonly KontorfishDbContext _db = InMemoryDatabase.Create();

    public void Dispose() => _db.Dispose();

    [Theory]
    [InlineData("Savings", true)]
    [InlineData("SAVINGS", true)]
    [InlineData(" savings ", true)]
    [InlineData("Savings 2", false)]
    public async Task Ignores_case_and_surrounding_spaces(string name, bool taken)
    {
        var savings = await AddAccountAsync("Savings");

        Assert.Equal(taken, await IsTakenAsync(savings.WorkspaceId, name));
    }

    [Fact]
    public async Task Ignores_Accounts_in_other_Workspaces()
    {
        await AddAccountAsync("Savings");
        var wallet = await AddAccountAsync("Wallet");

        Assert.False(await IsTakenAsync(wallet.WorkspaceId, "Savings"));
    }

    [Fact]
    public async Task Ignores_the_Account_that_is_being_edited()
    {
        var savings = await AddAccountAsync("Savings");

        Assert.False(await IsTakenAsync(savings.WorkspaceId, "SAVINGS", exceptFor: savings.Id));
    }

    private Task<bool> IsTakenAsync(Guid workspaceId, string name, Guid? exceptFor = null) =>
        _db.IsAccountNameTakenAsync(workspaceId, name, TestContext.Current.CancellationToken, exceptFor);

    /// <summary>Adds an Account in a Workspace of its own.</summary>
    private async Task<Account> AddAccountAsync(string name)
    {
        var workspace = new Workspace();
        _db.Workspaces.Add(workspace);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        var account = new Account { WorkspaceId = workspace.Id, Name = name, Type = AccountType.Savings, Currency = "EUR" };
        _db.Accounts.Add(account);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return account;
    }
}
