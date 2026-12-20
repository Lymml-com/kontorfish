using System.Security.Claims;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;

namespace Kontorfish.Api.Features.Preferences.SavePreferences;

public sealed class SavePreferencesEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapPut("/preferences", (
                SavePreferencesRequest request, ClaimsPrincipal user, KontorfishDbContext db, CancellationToken cancellationToken) =>
                new SavePreferencesHandler(db).HandleAsync(user.GetUserId(), request, cancellationToken))
            .WithName("SavePreferences")
            .WithTags("Preferences")
            .Produces(StatusCodes.Status400BadRequest)
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
