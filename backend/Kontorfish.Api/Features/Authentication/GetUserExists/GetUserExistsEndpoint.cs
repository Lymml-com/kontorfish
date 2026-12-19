using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;

namespace Kontorfish.Api.Features.Authentication.GetUserExists;

public sealed class GetUserExistsEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapGet("/users/exists", async (KontorfishDbContext db, CancellationToken cancellationToken) =>
                TypedResults.Ok(await new GetUserExistsHandler(db).HandleAsync(cancellationToken)))
            .WithName("GetUserExists")
            .WithTags("Authentication")
            // Signed-out visitors need it to get the sign-up or the sign-in form.
            .AllowAnonymous()
            .Produces<GetUserExistsResponse>(StatusCodes.Status200OK);
    }
}
