using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Workspaces;
using Kontorfish.Api.IntegrationTests.Features.Authentication;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.IntegrationTests.Common.Workspaces;

// Called directly on the real database, because no endpoint creates a second Workspace or adds a member.
public sealed class WorkspaceMembershipTests(SharedApp sharedApp)
{
    [Fact]
    public async Task Only_members_of_a_Workspace_pass_not_even_an_Admin()
    {
        var ct = TestContext.Current.CancellationToken;
        var app = await FirstUser.SignUpOnNewInstanceAsync(sharedApp, ct);
        await using var db = await Database.OpenAsync(app, ct);
        var admin = await db.Users.SingleAsync(ct);
        Assert.True(admin.IsAdmin);
        var adminsWorkspace = await db.Workspaces.SingleAsync(ct);

        var other = AddUser(db, "second@example.com");
        var othersWorkspace = AddWorkspace(db, other);
        await db.SaveChangesAsync(ct);

        Assert.True(await db.IsWorkspaceMemberAsync(admin.Id, adminsWorkspace.Id, ct));
        Assert.True(await db.IsWorkspaceMemberAsync(other.Id, othersWorkspace.Id, ct));
        Assert.False(await db.IsWorkspaceMemberAsync(admin.Id, othersWorkspace.Id, ct));
        Assert.False(await db.IsWorkspaceMemberAsync(other.Id, adminsWorkspace.Id, ct));
        Assert.False(await db.IsWorkspaceMemberAsync(admin.Id, Guid.NewGuid(), ct));
    }

    [Fact]
    public async Task Several_Users_can_be_members_of_one_Workspace()
    {
        var ct = TestContext.Current.CancellationToken;
        var app = await sharedApp.GetNewInstanceAsync(ct);
        await using var db = await Database.OpenAsync(app, ct);
        var first = AddUser(db, "first@example.com");
        var second = AddUser(db, "second@example.com");
        var shared = AddWorkspace(db, first, second);
        await db.SaveChangesAsync(ct);

        Assert.True(await db.IsWorkspaceMemberAsync(first.Id, shared.Id, ct));
        Assert.True(await db.IsWorkspaceMemberAsync(second.Id, shared.Id, ct));
    }

    [Fact]
    public async Task A_request_is_about_the_Workspace_it_names_or_about_the_only_one()
    {
        var ct = TestContext.Current.CancellationToken;
        var app = await sharedApp.GetNewInstanceAsync(ct);
        await using var db = await Database.OpenAsync(app, ct);
        var first = AddUser(db, "first@example.com");
        var second = AddUser(db, "second@example.com");
        var shared = AddWorkspace(db, first, second);
        var own = AddWorkspace(db, first);
        await db.SaveChangesAsync(ct);

        Assert.Equal(shared.Id, await db.FindWorkspaceAsync(second.Id, null, ct));
        Assert.Equal(own.Id, await db.FindWorkspaceAsync(first.Id, own.Id, ct));
        Assert.Null(await db.FindWorkspaceAsync(first.Id, null, ct));
        Assert.Null(await db.FindWorkspaceAsync(second.Id, own.Id, ct));
    }

    // Sign-up allows only one User, and no endpoint adds a member.
    private static User AddUser(DbContext db, string email) =>
        db.Add(new User { Id = Guid.NewGuid(), UserName = email, Email = email }).Entity;

    private static Workspace AddWorkspace(DbContext db, params User[] members)
    {
        var workspace = new Workspace { Name = "Finances" };
        foreach (var member in members)
        {
            workspace.Members.Add(new WorkspaceMember { UserId = member.Id });
        }

        return db.Add(workspace).Entity;
    }
}
