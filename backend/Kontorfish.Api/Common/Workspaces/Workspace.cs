namespace Kontorfish.Api.Common.Workspaces;

/// <summary>A separate set of finances, shared by its members.</summary>
public sealed class Workspace
{
    public Guid Id { get; private set; }

    /// <summary><c>null</c> until a User names it; the web app then shows a name in the reader's language.</summary>
    public string? Name { get; set; }

    public ICollection<WorkspaceMember> Members { get; } = [];
}
