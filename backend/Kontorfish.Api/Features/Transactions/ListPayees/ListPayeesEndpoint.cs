using System.Security.Claims;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Kontorfish.Api.Features.Transactions.ListPayees;

public sealed class ListPayeesEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapGet("/payees", async Task<Results<Ok<ListPayeesResponse>, NotFound>> (
                Guid? workspaceId,
                ClaimsPrincipal user,
                KontorfishDbContext db,
                CancellationToken cancellationToken) =>
            {
                var response = await new ListPayeesHandler(db).HandleAsync(user.GetUserId(), workspaceId, cancellationToken);
                return response is null ? TypedResults.NotFound() : TypedResults.Ok(response);
            })
            .WithName("ListPayees")
            .WithTags("Transactions", "RecurringTransactions")
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
