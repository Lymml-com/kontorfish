using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Accounts.GetAccount;

public sealed class GetAccountHandler(KontorfishDbContext db)
{
    /// <summary>Returns <c>null</c> if the Account doesn't exist or the User can't reach its Workspace.</summary>
    public Task<GetAccountResponse?> HandleAsync(Guid userId, Guid accountId, CancellationToken cancellationToken) =>
        db.AccountsOf(userId)
            .Where(account => account.Id == accountId)
            .Select(account => new GetAccountResponse(account.Id, account.Name, account.Type, account.Currency, account.Version))
            .SingleOrDefaultAsync(cancellationToken);
}
