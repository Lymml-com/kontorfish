using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Kontorfish.Api.Common.Workspaces;
using Kontorfish.Api.Features.Payees.GetPayee;
using Kontorfish.Api.Features.Payees.RenamePayee;
using Kontorfish.Api.Tests.Testing;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Kontorfish.Api.Tests.Features.Payees;

/// <summary>
/// Reading a payee, and what renaming finds before it saves. Saving itself uses locks and <c>ExecuteUpdate</c>, which only the
/// integration tests can run.
/// </summary>
public sealed class RenamePayeeHandlerTests : IDisposable
{
    private static readonly Guid Alice = Guid.NewGuid();

    private readonly KontorfishDbContext _db = InMemoryDatabase.Create();

    public void Dispose() => _db.Dispose();

    [Fact]
    public async Task Reads_only_payees_in_a_Workspace_the_User_is_a_member_of()
    {
        var own = await AddPayeeAsync(Alice, "Rewe");
        var others = await AddPayeeAsync(Guid.NewGuid(), "Doctor");
        var handler = new GetPayeeHandler(_db);
        var ct = TestContext.Current.CancellationToken;

        Assert.Equal(new GetPayeeResponse(own.Id, "Rewe", own.Version), await handler.HandleAsync(Alice, own.Id, ct));
        Assert.Null(await handler.HandleAsync(Alice, others.Id, ct));
    }

    [Theory]
    [InlineData(null, "name.missing")]
    [InlineData(" ", "name.missing")]
    [InlineData("12345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901", "name.tooLong")]
    public async Task Reports_an_invalid_name(string? name, string code)
    {
        var payee = await AddPayeeAsync(Alice, "Rewe");

        var result = await RenameAsync(payee, name, payee.Version);

        Assert.Equal([code], Assert.IsType<InvalidInput>(result.Result).Errors.Select(error => error.Code));
    }

    [Fact]
    public async Task Rejects_an_outdated_version_before_checking_the_name()
    {
        var payee = await AddPayeeAsync(Alice, "Rewe");

        Assert.IsType<Conflict>((await RenameAsync(payee, " ", payee.Version + 1)).Result);
    }

    [Fact]
    public async Task Finds_no_payee_in_another_Users_Workspace_whatever_the_version()
    {
        var payee = await AddPayeeAsync(Guid.NewGuid(), "Doctor");

        Assert.IsType<NotFound>((await RenameAsync(payee, " ", payee.Version)).Result);
        Assert.IsType<NotFound>((await RenameAsync(payee, " ", payee.Version + 1)).Result);
    }

    private Task<Results<NoContent, InvalidInput, NotFound, Conflict>> RenameAsync(Payee payee, string? name, uint version) =>
        new RenamePayeeHandler(_db).HandleAsync(
            Alice, payee.Id, new RenamePayeeRequest(name!, version), TestContext.Current.CancellationToken);

    private async Task<Payee> AddPayeeAsync(Guid member, string name)
    {
        var workspace = new Workspace();
        workspace.Members.Add(new WorkspaceMember { UserId = member });
        _db.Workspaces.Add(workspace);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        var payee = _db.Payees.Add(new Payee { WorkspaceId = workspace.Id, Name = name }).Entity;
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return payee;
    }
}
