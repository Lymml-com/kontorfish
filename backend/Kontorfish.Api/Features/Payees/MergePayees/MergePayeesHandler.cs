using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Payees.MergePayees;

public sealed class MergePayeesHandler(KontorfishDbContext db)
{
    /// <summary>Moves everything that names the payee to the kept one, and deletes the payee.</summary>
    public async Task<Results<NoContent, InvalidInput, NotFound, Conflict>> HandleAsync(
        Guid userId, Guid payeeId, MergePayeesRequest request, CancellationToken cancellationToken)
    {
        // Before the input, so that nobody learns from an error that a payee exists.
        if (await FindAsync(db.PayeesOf(userId), payeeId, request, cancellationToken) is not var (payee, kept))
        {
            return TypedResults.NotFound();
        }

        if (AreOutdated(payee, kept, request))
        {
            return TypedResults.Conflict();
        }

        if (CheckKeptPayee(payee, kept) is { } error)
        {
            return new InvalidInput(error);
        }

        // Waits for overlapping changes. The mentions of the kept payee stay as they are, so they need no lock.
        await using var transaction = await db.BeginWithLockedMentionsAsync(payee.WorkspaceId, [payeeId], cancellationToken);
        if (await FindAsync(db.Payees, payeeId, request, cancellationToken) is not var (current, currentKept))
        {
            // One of them has lost its last mention or has been merged since.
            return TypedResults.NotFound();
        }

        if (AreOutdated(current, currentKept, request))
        {
            return TypedResults.Conflict();
        }

        await db.MoveMentionsAsync(payeeId, request.KeptPayeeId, cancellationToken);
        await db.DeleteUnusedPayeesAsync([payeeId], cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return TypedResults.NoContent();
    }

    /// <summary>Both payees, or <c>null</c> if one of them isn't there.</summary>
    private static async Task<(Payee Payee, Payee Kept)?> FindAsync(
        IQueryable<Payee> payees, Guid payeeId, MergePayeesRequest request, CancellationToken cancellationToken)
    {
        var found = await payees
            .AsNoTracking()
            .Where(payee => payee.Id == payeeId || payee.Id == request.KeptPayeeId)
            .ToListAsync(cancellationToken);
        return found.Find(payee => payee.Id == payeeId) is { } merged && found.Find(payee => payee.Id == request.KeptPayeeId) is { } kept
            ? (merged, kept)
            : null;
    }

    private static bool AreOutdated(Payee payee, Payee kept, MergePayeesRequest request) =>
        payee.Version != request.Version || kept.Version != request.KeptVersion;

    private static InputError? CheckKeptPayee(Payee payee, Payee kept)
    {
        if (kept.Id == payee.Id)
        {
            return new InputError("#/keptPayeeId", "keptPayee.same", "A payee can't be merged into itself.");
        }

        return kept.WorkspaceId != payee.WorkspaceId
            ? new InputError("#/keptPayeeId", "keptPayee.otherWorkspace", "The payee to keep is in another Workspace.")
            : null;
    }
}
