using System.Security.Claims;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Kontorfish.Api.Features.Preferences.GetPreferences;

public sealed class GetPreferencesEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapGet("/preferences", async Task<Ok<GetPreferencesResponse>> (
                ClaimsPrincipal user, KontorfishDbContext db, CancellationToken cancellationToken) =>
                TypedResults.Ok(await new GetPreferencesHandler(db).HandleAsync(user.GetUserId(), cancellationToken)))
            .WithName("GetPreferences")
            .WithTags("Preferences")
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
