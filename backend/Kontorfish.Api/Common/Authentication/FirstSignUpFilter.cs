using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Workspaces;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Common.Authentication;

/// <summary>
/// Wraps Identity's register endpoint, which is always open: only the first sign-up gets through, and its User
/// becomes Admin (ADR 0010) and gets a Workspace. Identity's store saves through the same scoped DbContext, so it
/// joins the transaction.
/// </summary>
internal sealed class FirstSignUpFilter : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var ct = context.HttpContext.RequestAborted;
        var db = context.HttpContext.RequestServices.GetRequiredService<KontorfishDbContext>();

        // Simultaneous sign-ups check and create one after the other.
        await using var transaction = await db.BeginLockedTransactionAsync(AdvisoryLocks.FirstSignUp, ct);
        if (await FirstSignUp.IsCompletedAsync(db, ct))
        {
            return TypedResults.Problem(
                title: "Sign-up is closed",
                detail: "The first User of this instance has already signed up.",
                statusCode: StatusCodes.Status403Forbidden);
        }

        var result = await next(context);
        // The only User there can be is the one just created; after a rejected sign-up there is none.
        if (await db.Users.SingleOrDefaultAsync(ct) is { } user)
        {
            user.IsAdmin = true;
            db.Workspaces.Add(new Workspace
            {
                Name = Workspace.DefaultName,
                Members = { new WorkspaceMember { UserId = user.Id } },
            });
            db.FirstSignUps.Add(new FirstSignUp { CompletedAt = DateTimeOffset.UtcNow });
            await db.SaveChangesAsync(ct);
        }

        await transaction.CommitAsync(ct);
        return result;
    }
}
