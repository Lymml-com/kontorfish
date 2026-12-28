using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Payees.RenamePayee;

public sealed class RenamePayeeHandler(KontorfishDbContext db)
{
    public async Task<Results<NoContent, InvalidInput, NotFound, Conflict>> HandleAsync(
        Guid userId, Guid payeeId, RenamePayeeRequest request, CancellationToken cancellationToken)
    {
        // Before the input, so that nobody learns from an error that the payee exists.
        if (await FindAsync(db.PayeesOf(userId), payeeId, cancellationToken) is not { } before)
        {
            return TypedResults.NotFound();
        }

        if (before.Version != request.Version)
        {
            return TypedResults.Conflict();
        }

        if (!NewName.TryParse(request.Name, out var name, out var nameError))
        {
            return new InvalidInput(nameError);
        }

        // Waits for overlapping changes, after which the version or the name's owner can be another one. What names the payee
        // stays as it is and needs no lock (ADR 0021).
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await db.LockPayeesAsync([before.WorkspaceId], cancellationToken);
        if (await FindAsync(db.Payees, payeeId, cancellationToken) is not { } current)
        {
            // Its last mention has been removed since.
            return TypedResults.NotFound();
        }

        if (current.Version != request.Version)
        {
            return TypedResults.Conflict();
        }

        if (await db.FindPayeeAsync(current.WorkspaceId, name, cancellationToken) is { } namesake && namesake.Id != payeeId)
        {
            return new InvalidInput(NewName.TakenBy(namesake));
        }

        // Also if the name stays the same, because every edit counts as a change (ADR 0016).
        await db.Payees
            .Where(payee => payee.Id == payeeId)
            .ExecuteUpdateAsync(update => update.SetProperty(payee => payee.Name, name), cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return TypedResults.NoContent();
    }

    private static Task<Payee?> FindAsync(IQueryable<Payee> payees, Guid id, CancellationToken cancellationToken) =>
        payees.AsNoTracking().SingleOrDefaultAsync(payee => payee.Id == id, cancellationToken);
}
