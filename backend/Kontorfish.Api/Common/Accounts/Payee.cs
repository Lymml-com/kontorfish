namespace Kontorfish.Api.Common.Accounts;

/// <summary>
/// The other party of expenses and income, outside the Workspace. It exists only while a transaction names it (ADR 0018), so
/// only <see cref="Payees"/> creates and deletes one.
/// </summary>
public sealed class Payee
{
    /// <summary>
    /// The collation that decides which names differ only in case. Named, because the database's own may know only ASCII.
    /// </summary>
    public const string NameCollation = "und-x-icu";

    public Guid Id { get; private set; }

    public required Guid WorkspaceId { get; init; }

    /// <summary>As the User who first entered it spelled it, without surrounding spaces.</summary>
    public required string Name { get; init; }

    /// <summary>The name in lower case, which is unique in the Workspace. The database works it out.</summary>
    public string NormalizedName { get; private set; } = "";
}
