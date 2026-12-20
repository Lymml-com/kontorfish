namespace Kontorfish.Api.Common.Workspaces;

/// <summary>A separate set of finances, shared by its members.</summary>
public sealed class Workspace
{
    /// <summary>
    /// The name of the Workspace every User gets. The migration that gave existing Users theirs repeats it.
    /// </summary>
    public const string DefaultName = "Personal";

    public Guid Id { get; private set; }

    public required string Name { get; set; }

    public ICollection<WorkspaceMember> Members { get; } = [];
}
