using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;

namespace Kontorfish.Api.Features.Authentication.GetUserExists;

public sealed class GetUserExistsHandler(KontorfishDbContext db)
{
    public async Task<GetUserExistsResponse> HandleAsync(CancellationToken cancellationToken) =>
        new(await FirstSignUp.IsCompletedAsync(db, cancellationToken));
}
