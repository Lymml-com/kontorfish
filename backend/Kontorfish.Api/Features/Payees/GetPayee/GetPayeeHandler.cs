using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Payees.GetPayee;

public sealed class GetPayeeHandler(KontorfishDbContext db)
{
    /// <summary>Returns <c>null</c> if the payee doesn't exist or the User can't reach its Workspace.</summary>
    public Task<GetPayeeResponse?> HandleAsync(Guid userId, Guid payeeId, CancellationToken cancellationToken) =>
        db.PayeesOf(userId)
            .Where(payee => payee.Id == payeeId)
            .Select(payee => new GetPayeeResponse(payee.Id, payee.Name, payee.Version))
            .SingleOrDefaultAsync(cancellationToken);
}
