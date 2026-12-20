using System.Security.Claims;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;

namespace Kontorfish.Api.Features.Accounts.CreateAccount;

public sealed class CreateAccountEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapPost("/accounts", (
                Guid? workspaceId,
                CreateAccountRequest request,
                ClaimsPrincipal user,
                KontorfishDbContext db,
                TimeProvider time,
                CancellationToken cancellationToken) =>
                new CreateAccountHandler(db, time).HandleAsync(user.GetUserId(), workspaceId, request, cancellationToken))
            .WithName("CreateAccount")
            .WithTags("Accounts")
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
