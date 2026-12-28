using System.Security.Claims;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;

namespace Kontorfish.Api.Features.Payees.RenamePayee;

public sealed class RenamePayeeEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapPut("/payees/{payeeId:guid}", (
                Guid payeeId, RenamePayeeRequest request, ClaimsPrincipal user, KontorfishDbContext db, CancellationToken cancellationToken) =>
                new RenamePayeeHandler(db).HandleAsync(user.GetUserId(), payeeId, request, cancellationToken))
            .WithName("RenamePayee")
            .WithTags("Payees")
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
