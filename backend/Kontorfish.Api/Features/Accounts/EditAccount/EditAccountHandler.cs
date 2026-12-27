using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Accounts.EditAccount;

public sealed class EditAccountHandler(KontorfishDbContext db)
{
    public async Task<Results<NoContent, InvalidInput, NotFound, Conflict>> HandleAsync(
        Guid userId, Guid accountId, EditAccountRequest request, CancellationToken cancellationToken)
    {
        // Before the input, so that nobody learns from an error that the Account exists.
        var version = await db.AccountsOf(userId)
            .Where(account => account.Id == accountId)
            .Select(account => (uint?)account.Version)
            .SingleOrDefaultAsync(cancellationToken);
        if (version is null)
        {
            return TypedResults.NotFound();
        }

        if (version != request.Version)
        {
            return TypedResults.Conflict();
        }

        if (!AccountName.TryParse(request.Name, out var name, out var nameError))
        {
            return new InvalidInput(nameError);
        }

        // Waits for an overlapping change, after which the version no longer matches.
        var updated = await db.Accounts
            .Where(account => account.Id == accountId && account.Version == request.Version)
            .ExecuteUpdateAsync(
                update => update
                    .SetProperty(account => account.Name, name)
                    .SetProperty(account => account.Type, request.Type),
                cancellationToken);
        // Nothing deletes an Account, so it has changed.
        return updated > 0 ? TypedResults.NoContent() : TypedResults.Conflict();
    }
}
