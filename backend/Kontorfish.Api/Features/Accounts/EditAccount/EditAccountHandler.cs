using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Kontorfish.Api.Features.Accounts.EditAccount;

public sealed class EditAccountHandler(KontorfishDbContext db)
{
    public async Task<Results<NoContent, InvalidInput, NotFound, Conflict>> HandleAsync(
        Guid userId, Guid accountId, EditAccountRequest request, CancellationToken cancellationToken)
    {
        var found = db.AccountsOf(userId).Where(account => account.Id == accountId);

        // Before the input, so that nobody learns from an error that the Account exists.
        var current = await found
            .Select(account => new { account.Version, account.WorkspaceId })
            .SingleOrDefaultAsync(cancellationToken);
        if (current is null)
        {
            return TypedResults.NotFound();
        }

        if (current.Version != request.Version)
        {
            return TypedResults.Conflict();
        }

        if (!AccountName.TryParse(request.Name, out var name, out var nameError))
        {
            return new InvalidInput(nameError);
        }

        if (await db.IsAccountNameTakenAsync(current.WorkspaceId, name, cancellationToken, exceptFor: accountId))
        {
            return new InvalidInput(AccountName.Taken);
        }

        try
        {
            // Waits for an overlapping change, after which the version no longer matches.
            var updated = await found
                .Where(account => account.Version == request.Version)
                .ExecuteUpdateAsync(
                    update => update
                        .SetProperty(account => account.Name, name)
                        .SetProperty(account => account.Type, request.Type),
                    cancellationToken);
            // Nothing deletes an Account, so it has changed.
            return updated > 0 ? TypedResults.NoContent() : TypedResults.Conflict();
        }
        catch (PostgresException exception) when (AccountName.IsNameTakenViolation(exception))
        {
            return new InvalidInput(AccountName.Taken);
        }
    }
}
