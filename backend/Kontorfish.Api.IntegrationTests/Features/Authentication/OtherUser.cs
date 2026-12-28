using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Workspaces;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.IntegrationTests.Features.Authentication;

/// <summary>A second User with a Workspace of their own, added directly because sign-up allows only one.</summary>
internal static class OtherUser
{
    private const string Email = "second@example.com";

    /// <summary>Adds the User and returns a browser in which they are signed in, and their Workspace.</summary>
    public static async Task<(HttpClient Browser, Guid WorkspaceId)> SignInAsync(DistributedApplication app, CancellationToken ct)
    {
        var user = new User
        {
            Id = Guid.NewGuid(),
            UserName = Email,
            NormalizedUserName = Email.ToUpperInvariant(),
            Email = Email,
            NormalizedEmail = Email.ToUpperInvariant(),
            SecurityStamp = Guid.NewGuid().ToString(),
        };
        user.PasswordHash = new PasswordHasher<User>().HashPassword(user, FirstUser.Password);
        var workspace = new Workspace { Name = "Finances", Members = { new WorkspaceMember { UserId = user.Id } } };
        await using var db = await Database.OpenAsync(app, ct);
        db.AddRange(user, workspace);
        await db.SaveChangesAsync(ct);

        var browser = KontorfishApp.CreateBrowser(app);
        using var signIn = await FirstUser.PostSignInAsync(browser, Email, FirstUser.Password, ct);
        signIn.EnsureSuccessStatusCode();
        return (browser, workspace.Id);
    }

    /// <summary>Like <see cref="SignInAsync"/>, for a User who is also a member of this Workspace, which no endpoint allows yet.</summary>
    public static async Task<HttpClient> SignInAsMemberAsync(DistributedApplication app, Guid workspaceId, CancellationToken ct)
    {
        var (browser, ownWorkspace) = await SignInAsync(app, ct);
        await using var db = await Database.OpenAsync(app, ct);
        var user = await db.WorkspaceMembers.Where(m => m.WorkspaceId == ownWorkspace).Select(m => m.UserId).SingleAsync(ct);
        db.Add(new WorkspaceMember { WorkspaceId = workspaceId, UserId = user });
        await db.SaveChangesAsync(ct);
        return browser;
    }
}
