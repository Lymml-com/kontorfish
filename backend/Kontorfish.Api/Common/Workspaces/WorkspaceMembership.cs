using Kontorfish.Api.Common.Database;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Common.Workspaces;

/// <summary>
/// The only place that decides which Workspaces a User can reach: those they are a member of. Being an Admin makes no
/// difference. Everything in a Workspace must be read and saved through one of these.
/// </summary>
public static class WorkspaceMembership
{
    /// <summary>The Workspaces the User is a member of, to filter a query with.</summary>
    public static IQueryable<Workspace> WorkspacesOf(this KontorfishDbContext db, Guid userId) =>
        db.Workspaces.Where(workspace => workspace.Members.Any(member => member.UserId == userId));

    public static Task<bool> IsWorkspaceMemberAsync(
        this KontorfishDbContext db, Guid userId, Guid workspaceId, CancellationToken cancellationToken) =>
        db.WorkspacesOf(userId).AnyAsync(workspace => workspace.Id == workspaceId, cancellationToken);

    /// <summary>
    /// The Workspace a request is about: the one it names, or the User's only one if it names none. <c>null</c>, to be
    /// answered with 404, if the User isn't a member of it or is a member of several and has to name one.
    /// </summary>
    public static async Task<Guid?> FindWorkspaceAsync(
        this KontorfishDbContext db, Guid userId, Guid? workspaceId, CancellationToken cancellationToken)
    {
        var candidates = await db.WorkspacesOf(userId)
            .Where(workspace => workspaceId == null || workspace.Id == workspaceId)
            .Select(workspace => workspace.Id)
            .ToListAsync(cancellationToken);
        return candidates is [var only] ? only : null;
    }
}
