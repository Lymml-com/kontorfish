namespace Kontorfish.Api.Common.Workspaces;

/// <summary>A User who can reach a Workspace. All members have equal rights.</summary>
public sealed class WorkspaceMember
{
    public Guid WorkspaceId { get; init; }

    public Guid UserId { get; init; }
}
