namespace Kontorfish.Api.Common.Workspaces;

/// <summary>A separate set of finances, shared by its members.</summary>
public sealed class Workspace
{
    public Guid Id { get; private set; }

    /// <summary><c>null</c> until a User names it (ADR 0013). No page shows or changes it yet.</summary>
    public string? Name { get; set; }

    public ICollection<WorkspaceMember> Members { get; } = [];
}
