using Kontorfish.Api.Common.Database;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Common.Authentication;

/// <summary>
/// Wraps Identity's register endpoint, which is always open: only the first sign-up gets through, and its User
/// becomes Admin (ADR 0010). Identity's store saves through the same scoped DbContext, so it joins the transaction.
/// </summary>
internal sealed class FirstSignUpFilter : IEndpointFilter
{
    // Any constant works, as long as it differs from MigrationLock.Key.
    private const long LockKey = 0x5369676E5570;

    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var ct = context.HttpContext.RequestAborted;
        var db = context.HttpContext.RequestServices.GetRequiredService<KontorfishDbContext>();

        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        // Held until the transaction ends, so simultaneous sign-ups check and create one after the other.
        await db.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock({LockKey})", ct);
        if (await db.Users.AnyAsync(ct))
        {
            return TypedResults.Problem(
                title: "Sign-up is closed",
                detail: "This instance already has a User.",
                statusCode: StatusCodes.Status403Forbidden);
        }

        var result = await next(context);
        // The only User there can be is the one just created; after a rejected sign-up there is none.
        await db.Users.ExecuteUpdateAsync(users => users.SetProperty(user => user.IsAdmin, true), ct);
        await transaction.CommitAsync(ct);
        return result;
    }
}
