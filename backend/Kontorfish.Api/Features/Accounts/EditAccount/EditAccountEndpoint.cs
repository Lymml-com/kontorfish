using System.Security.Claims;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;

namespace Kontorfish.Api.Features.Accounts.EditAccount;

public sealed class EditAccountEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapPut("/accounts/{accountId:guid}", (
                Guid accountId, JsonBody<EditAccountRequest> body, ClaimsPrincipal user, KontorfishDbContext db, CancellationToken cancellationToken) =>
                new EditAccountHandler(db).HandleAsync(user.GetUserId(), accountId, body, cancellationToken))
            .WithName("EditAccount")
            .WithTags("Accounts")
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
