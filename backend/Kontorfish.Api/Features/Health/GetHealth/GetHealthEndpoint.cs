using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;

namespace Kontorfish.Api.Features.Health.GetHealth;

public sealed class GetHealthEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapGet("/health", async (KontorfishDbContext db, CancellationToken cancellationToken) =>
            {
                var response = await new GetHealthHandler(db).HandleAsync(cancellationToken);
                var statusCode = response.Status == HealthStatus.Healthy
                    ? StatusCodes.Status200OK
                    : StatusCodes.Status503ServiceUnavailable;
                return TypedResults.Json(response, statusCode: statusCode);
            })
            .WithName("GetHealth")
            .WithTags("Health")
            // Container health checks and monitoring have no session.
            .AllowAnonymous()
            .Produces<GetHealthResponse>(StatusCodes.Status200OK)
            .Produces<GetHealthResponse>(StatusCodes.Status503ServiceUnavailable);
    }
}
