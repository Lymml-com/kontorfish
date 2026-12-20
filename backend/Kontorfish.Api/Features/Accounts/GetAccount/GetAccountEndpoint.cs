using System.Security.Claims;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Kontorfish.Api.Features.Accounts.GetAccount;

public sealed class GetAccountEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapGet("/accounts/{accountId:guid}", async Task<Results<Ok<GetAccountResponse>, NotFound>> (
                Guid accountId, ClaimsPrincipal user, KontorfishDbContext db, CancellationToken cancellationToken) =>
            {
                var response = await new GetAccountHandler(db).HandleAsync(user.GetUserId(), accountId, cancellationToken);
                return response is null ? TypedResults.NotFound() : TypedResults.Ok(response);
            })
            .WithName("GetAccount")
            .WithTags("Accounts", "Transactions")
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
