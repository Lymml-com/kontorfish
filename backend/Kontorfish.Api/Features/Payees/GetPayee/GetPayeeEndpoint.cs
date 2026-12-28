using System.Security.Claims;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Kontorfish.Api.Features.Payees.GetPayee;

public sealed class GetPayeeEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapGet("/payees/{payeeId:guid}", async Task<Results<Ok<GetPayeeResponse>, NotFound>> (
                Guid payeeId, ClaimsPrincipal user, KontorfishDbContext db, CancellationToken cancellationToken) =>
            {
                var response = await new GetPayeeHandler(db).HandleAsync(user.GetUserId(), payeeId, cancellationToken);
                return response is null ? TypedResults.NotFound() : TypedResults.Ok(response);
            })
            .WithName("GetPayee")
            .WithTags("Payees")
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
