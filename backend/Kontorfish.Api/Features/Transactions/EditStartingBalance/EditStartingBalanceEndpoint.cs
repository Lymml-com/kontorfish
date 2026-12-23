using System.Security.Claims;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;

namespace Kontorfish.Api.Features.Transactions.EditStartingBalance;

public sealed class EditStartingBalanceEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapPut("/accounts/{accountId:guid}/starting-balance", (
                Guid accountId,
                EditStartingBalanceRequest request,
                ClaimsPrincipal user,
                KontorfishDbContext db,
                TimeProvider time,
                CancellationToken cancellationToken) =>
                new EditStartingBalanceHandler(db, time).HandleAsync(user.GetUserId(), accountId, request, cancellationToken))
            .WithName("EditStartingBalance")
            .WithTags("Transactions")
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
