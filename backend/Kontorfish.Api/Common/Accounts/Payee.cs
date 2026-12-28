namespace Kontorfish.Api.Common.Accounts;

/// <summary>
/// The other party of expenses and income, outside the Workspace. It exists only while a transaction or a
/// recurring transaction names it (ADR 0019), so only <see cref="Payees"/> creates and deletes one.
/// </summary>
public sealed class Payee
{
    public Guid Id { get; private set; }

    public required Guid WorkspaceId { get; init; }

    /// <summary>
    /// As the User who first entered it spelled it, without surrounding spaces. Unique in the Workspace, as
    /// <see cref="Database.SameName"/> compares it.
    /// </summary>
    public required string Name { get; init; }
}
