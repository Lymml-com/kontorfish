using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Kontorfish.Api.Common.Workspaces;
using Kontorfish.Api.Features.Accounts.EditAccount;
using Kontorfish.Api.Tests.Testing;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Kontorfish.Api.Tests.Features.Accounts;

/// <summary>
/// What the handler finds before it saves. Saving itself uses <c>ExecuteUpdate</c>, which only the integration tests can
/// run.
/// </summary>
public sealed class EditAccountHandlerTests : IDisposable
{
    private static readonly Guid Alice = Guid.NewGuid();

    private readonly KontorfishDbContext _db = InMemoryDatabase.Create();

    public void Dispose() => _db.Dispose();

    [Fact]
    public async Task Reports_an_invalid_name()
    {
        var account = await AddAccountAsync(Alice);

        var result = await HandleAsync(account, account.Version);

        Assert.Equal(["name.missing"], Assert.IsType<InvalidInput>(result.Result).Errors.Select(error => error.Code));
    }

    [Fact]
    public async Task Rejects_an_outdated_version_before_checking_the_input()
    {
        var account = await AddAccountAsync(Alice);

        Assert.IsType<Conflict>((await HandleAsync(account, account.Version + 1)).Result);
    }

    [Fact]
    public async Task Finds_no_Account_in_another_Users_Workspace_whatever_the_version()
    {
        var account = await AddAccountAsync(Guid.NewGuid());

        Assert.IsType<NotFound>((await HandleAsync(account, account.Version)).Result);
        Assert.IsType<NotFound>((await HandleAsync(account, account.Version + 1)).Result);
    }

    private Task<Results<NoContent, InvalidInput, NotFound, Conflict>> HandleAsync(Account account, uint version) =>
        new EditAccountHandler(_db).HandleAsync(
            Alice, account.Id, new EditAccountRequest(" ", AccountType.Cash, version), TestContext.Current.CancellationToken);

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
