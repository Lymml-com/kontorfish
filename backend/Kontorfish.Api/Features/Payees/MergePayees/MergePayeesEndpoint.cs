using System.Security.Claims;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;

namespace Kontorfish.Api.Features.Payees.MergePayees;

public sealed class MergePayeesEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapPost("/payees/{payeeId:guid}/merge", (
                Guid payeeId, MergePayeesRequest request, ClaimsPrincipal user, KontorfishDbContext db, CancellationToken cancellationToken) =>
                new MergePayeesHandler(db).HandleAsync(user.GetUserId(), payeeId, request, cancellationToken))
            .WithName("MergePayees")
            .WithTags("Payees")
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
