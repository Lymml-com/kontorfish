using System.Security.Claims;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;

namespace Kontorfish.Api.Features.Transactions.DeleteStartingBalance;

public sealed class DeleteStartingBalanceEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapDelete("/accounts/{accountId:guid}/starting-balance", (
                Guid accountId, ClaimsPrincipal user, KontorfishDbContext db, CancellationToken cancellationToken) =>
                new DeleteStartingBalanceHandler(db).HandleAsync(user.GetUserId(), accountId, cancellationToken))
            .WithName("DeleteStartingBalance")
            .WithTags("Transactions")
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
