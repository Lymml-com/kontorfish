using System.Security.Claims;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;

namespace Kontorfish.Api.Features.Transactions.AddStartingBalance;

public sealed class AddStartingBalanceEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapPost("/accounts/{accountId:guid}/starting-balance", (
                Guid accountId,
                AddStartingBalanceRequest request,
                ClaimsPrincipal user,
                KontorfishDbContext db,
                TimeProvider time,
                CancellationToken cancellationToken) =>
                new AddStartingBalanceHandler(db, time).HandleAsync(user.GetUserId(), accountId, request, cancellationToken))
            .WithName("AddStartingBalance")
            .WithTags("Transactions")
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
