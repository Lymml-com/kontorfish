namespace Kontorfish.Api.Common.Accounts;

/// <summary>A payee as the API returns it with what names it.</summary>
/// <param name="Id">The payee's ID.</param>
/// <param name="Name">The payee's name.</param>
public sealed record NamedPayee(Guid Id, string Name);

/// <summary>
/// The other party of expenses and income, outside the Workspace. It exists only while a transaction or a
/// recurring transaction names it (ADR 0019), so only <see cref="Payees"/> creates and deletes one.
/// </summary>
public sealed class Payee
{
    public Guid Id { get; private set; }

    public required Guid WorkspaceId { get; init; }

    /// <summary>
    /// As the User who first entered it or last renamed it spelled it, without surrounding spaces. Unique in the Workspace,
    /// as <see cref="Database.SameName"/> compares it.
    /// </summary>
    public required string Name { get; init; }

    /// <summary>
    /// Changes when the payee is renamed, but not with what names it, so that a request based on an older state can be
    /// rejected (ADR 0016). PostgreSQL's <c>xmin</c>, so nothing has to set it.
    /// </summary>
    public uint Version { get; private set; }
}
