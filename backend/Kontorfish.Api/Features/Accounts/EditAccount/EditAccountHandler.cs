using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Accounts.EditAccount;

public sealed class EditAccountHandler(KontorfishDbContext db)
{
    public async Task<Results<NoContent, InvalidInput, NotFound>> HandleAsync(
        Guid userId, Guid accountId, EditAccountRequest request, CancellationToken cancellationToken)
    {
        // Before the input, so that nobody learns from an error that the Account exists.
        var account = await db.AccountsOf(userId).SingleOrDefaultAsync(account => account.Id == accountId, cancellationToken);
        if (account is null)
        {
            return TypedResults.NotFound();
        }

        if (!AccountName.TryParse(request.Name, out var name, out var nameError))
        {
            return new InvalidInput(nameError);
        }

        account.Name = name;
        account.Type = request.Type;
        await db.SaveChangesAsync(cancellationToken);
        return TypedResults.NoContent();
    }
}
