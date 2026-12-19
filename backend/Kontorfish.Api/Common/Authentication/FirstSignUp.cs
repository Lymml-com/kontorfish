using Kontorfish.Api.Common.Database;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Common.Authentication;

/// <summary>
/// The single row that keeps sign-up closed, even after every User is deleted: otherwise a stranger could become
/// Admin of an instance that still holds data (ADR 0010).
/// </summary>
public sealed class FirstSignUp
{
    /// <summary>Always the same, so that the primary key allows only one row.</summary>
    public int Id { get; private set; } = 1;

    public DateTimeOffset CompletedAt { get; init; }

    /// <summary>Whether the instance has a User or ever had one who signed up.</summary>
    public static async Task<bool> IsCompletedAsync(KontorfishDbContext db, CancellationToken cancellationToken) =>
        await db.FirstSignUps.AnyAsync(cancellationToken) || await db.Users.AnyAsync(cancellationToken);
}
