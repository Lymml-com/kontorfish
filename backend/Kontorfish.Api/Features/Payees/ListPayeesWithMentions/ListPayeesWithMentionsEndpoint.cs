using System.Security.Claims;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Kontorfish.Api.Features.Payees.ListPayeesWithMentions;

public sealed class ListPayeesWithMentionsEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapGet("/payees/with-mentions", async Task<Results<Ok<ListPayeesWithMentionsResponse>, NotFound>> (
                Guid? workspaceId,
                ClaimsPrincipal user,
                KontorfishDbContext db,
                CancellationToken cancellationToken) =>
            {
                var response = await new ListPayeesWithMentionsHandler(db)
                    .HandleAsync(user.GetUserId(), workspaceId, cancellationToken);
                return response is null ? TypedResults.NotFound() : TypedResults.Ok(response);
            })
            .WithName("ListPayeesWithMentions")
            .WithTags("Payees")
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
