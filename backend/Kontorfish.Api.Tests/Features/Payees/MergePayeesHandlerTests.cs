using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Kontorfish.Api.Common.Workspaces;
using Kontorfish.Api.Features.Payees.MergePayees;
using Kontorfish.Api.Tests.Testing;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Kontorfish.Api.Tests.Features.Payees;

/// <summary>
/// What merging finds before it saves. Saving itself uses locks and <c>ExecuteUpdate</c>, which only the integration tests can
/// run.
/// </summary>
public sealed class MergePayeesHandlerTests : IDisposable
{
    private static readonly Guid Alice = Guid.NewGuid();

    private readonly KontorfishDbContext _db = InMemoryDatabase.Create();

    public void Dispose() => _db.Dispose();

    [Fact]
    public async Task Rejects_the_payee_itself_and_one_of_the_Users_other_Workspaces()
    {
        var payee = await AddPayeeAsync(Alice, "Rwe");
        var elsewhere = await AddPayeeAsync(Alice, "Rewe");

        Assert.Equal(["keptPayee.same"], CodesOf(await MergeAsync(payee, payee)));
        Assert.Equal(["keptPayee.otherWorkspace"], CodesOf(await MergeAsync(payee, elsewhere)));
    }

    [Fact]
    public async Task Rejects_an_outdated_version_of_either_before_checking_the_input()
    {
        var payee = await AddPayeeAsync(Alice, "Rwe");
        var elsewhere = await AddPayeeAsync(Alice, "Rewe");

        Assert.IsType<Conflict>((await MergeAsync(payee, elsewhere, versionsAhead: 1)).Result);
        Assert.IsType<Conflict>((await MergeAsync(payee, elsewhere, keptVersionsAhead: 1)).Result);
        Assert.IsType<Conflict>((await MergeAsync(payee, payee, keptVersionsAhead: 1)).Result);
    }

    [Fact]
    public async Task Finds_no_payee_in_another_Users_Workspace_whatever_the_versions()
    {
        var own = await AddPayeeAsync(Alice, "Rewe");
        var others = await AddPayeeAsync(Guid.NewGuid(), "Doctor");

        foreach (var (payee, kept) in ((Payee, Payee)[])[(own, others), (others, own), (others, others)])
        {
            Assert.IsType<NotFound>((await MergeAsync(payee, kept)).Result);
            Assert.IsType<NotFound>((await MergeAsync(payee, kept, versionsAhead: 1)).Result);
        }
    }

    private Task<Results<NoContent, InvalidInput, NotFound, Conflict>> MergeAsync(
        Payee payee, Payee kept, uint versionsAhead = 0, uint keptVersionsAhead = 0) =>
        new MergePayeesHandler(_db).HandleAsync(
            Alice,
            payee.Id,
            new MergePayeesRequest(kept.Id, payee.Version + versionsAhead, kept.Version + keptVersionsAhead),
            TestContext.Current.CancellationToken);

    private static IEnumerable<string> CodesOf(Results<NoContent, InvalidInput, NotFound, Conflict> result) =>
        Assert.IsType<InvalidInput>(result.Result).Errors.Select(error => error.Code);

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
