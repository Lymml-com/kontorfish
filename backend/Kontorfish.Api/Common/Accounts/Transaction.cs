namespace Kontorfish.Api.Common.Accounts;

/// <summary>A change to an Account's balance, which is the sum of its transactions (ADR 0012).</summary>
public sealed class Transaction
{
    /// <summary>
    /// The largest <see cref="Amount"/>, positive or negative. It leaves room for thousands of them in one balance before
    /// the sum exceeds 2^53, up to which the JSON numbers in a browser are exact.
    /// </summary>
    public const long MaxAmount = 1_000_000_000_000;

    public Guid Id { get; private set; }

    public Guid AccountId { get; private set; }

    public required TransactionType Type { get; init; }

    /// <summary>The day it counts for, as on a bank statement. A calendar day, so it is never converted.</summary>
    public required DateOnly Date { get; set; }

    /// <summary>In the minor unit of <see cref="Currency"/> (ADR 0003).</summary>
    public required long Amount { get; set; }

    /// <summary>ISO 4217 code. The database only accepts the Account's currency.</summary>
    public required string Currency { get; init; }

    /// <summary>What the User recognises it by. Only an opening transaction has none.</summary>
    public string? Title { get; set; }

    /// <summary>Who was paid or who paid, if the User has entered it.</summary>
    public string? Payee { get; set; }

    public string? Description { get; set; }

    /// <summary>When it was entered, in UTC.</summary>
    public required DateTimeOffset CreatedAt { get; init; }

    /// <summary>IANA name of the time zone that applied to the User when it was entered.</summary>
    public required string TimeZone { get; init; }
}
