namespace Kontorfish.Api.Common.Accounts;

/// <summary>Anything with a balance of its own in one currency. It belongs to one Workspace.</summary>
public sealed class Account
{
    public Guid Id { get; private set; }

    public required Guid WorkspaceId { get; init; }

    public required string Name { get; set; }

    public required AccountType Type { get; set; }

    /// <summary>ISO 4217 code of the currency all its amounts are in (ADR 0003). It never changes.</summary>
    public required string Currency { get; init; }

    /// <summary>The only source of its balance (ADR 0012).</summary>
    public ICollection<Transaction> Transactions { get; } = [];
}
