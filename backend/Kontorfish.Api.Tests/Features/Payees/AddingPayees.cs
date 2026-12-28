using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Workspaces;

namespace Kontorfish.Api.Tests.Features.Payees;

internal static class AddingPayees
{
    /// <summary>Adds a payee in a new Workspace with this member.</summary>
    public static async Task<Payee> AddPayeeAsync(this KontorfishDbContext db, Guid member, string name)
    {
        var workspace = new Workspace();
        workspace.Members.Add(new WorkspaceMember { UserId = member });
        db.Workspaces.Add(workspace);
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);
        var payee = db.Payees.Add(new Payee { WorkspaceId = workspace.Id, Name = name }).Entity;
        await db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return payee;
    }
}
