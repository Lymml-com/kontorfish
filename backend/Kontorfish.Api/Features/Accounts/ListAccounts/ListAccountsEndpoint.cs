using System.Security.Claims;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Kontorfish.Api.Features.Accounts.ListAccounts;

public sealed class ListAccountsEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapGet("/accounts", async Task<Results<Ok<ListAccountsResponse>, NotFound>> (
                Guid? workspaceId, ClaimsPrincipal user, KontorfishDbContext db, CancellationToken cancellationToken) =>
            {
                var response = await new ListAccountsHandler(db).HandleAsync(user.GetUserId(), workspaceId, cancellationToken);
                return response is null ? TypedResults.NotFound() : TypedResults.Ok(response);
            })
            .WithName("ListAccounts")
            .WithTags("Accounts", "Transactions")
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
