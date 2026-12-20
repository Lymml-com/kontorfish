using System.Security.Claims;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Kontorfish.Api.Features.Transactions.GetStartingBalance;

public sealed class GetStartingBalanceEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapGet("/accounts/{accountId:guid}/starting-balance", async Task<Results<Ok<GetStartingBalanceResponse>, NotFound>> (
                Guid accountId, ClaimsPrincipal user, KontorfishDbContext db, CancellationToken cancellationToken) =>
            {
                var response = await new GetStartingBalanceHandler(db).HandleAsync(user.GetUserId(), accountId, cancellationToken);
                return response is null ? TypedResults.NotFound() : TypedResults.Ok(response);
            })
            .WithName("GetStartingBalance")
            .WithTags("Transactions")
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
