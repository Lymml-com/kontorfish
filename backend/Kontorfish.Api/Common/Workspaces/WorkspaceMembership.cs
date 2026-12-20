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
}
