using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Features.Payees.GetPayee;
using Kontorfish.Api.Tests.Testing;

namespace Kontorfish.Api.Tests.Features.Payees;

public sealed class GetPayeeHandlerTests : IDisposable
{
    private static readonly Guid Alice = Guid.NewGuid();

    private readonly KontorfishDbContext _db = InMemoryDatabase.Create();

    public void Dispose() => _db.Dispose();

    [Fact]
    public async Task Reads_only_payees_in_a_Workspace_the_User_is_a_member_of()
    {
        var own = await _db.AddPayeeAsync(Alice, "Rewe");
        var others = await _db.AddPayeeAsync(Guid.NewGuid(), "Doctor");
        var handler = new GetPayeeHandler(_db);
        var ct = TestContext.Current.CancellationToken;

        Assert.Equal(new GetPayeeResponse(own.Id, "Rewe", own.Version), await handler.HandleAsync(Alice, own.Id, ct));
        Assert.Null(await handler.HandleAsync(Alice, others.Id, ct));
    }
}
