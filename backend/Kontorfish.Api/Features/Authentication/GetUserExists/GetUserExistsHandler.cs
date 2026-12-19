using Kontorfish.Api.Common.Database;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Authentication.GetUserExists;

public sealed class GetUserExistsHandler(KontorfishDbContext db)
{
    public async Task<GetUserExistsResponse> HandleAsync(CancellationToken cancellationToken) =>
        new(await db.Users.AnyAsync(cancellationToken));
}
