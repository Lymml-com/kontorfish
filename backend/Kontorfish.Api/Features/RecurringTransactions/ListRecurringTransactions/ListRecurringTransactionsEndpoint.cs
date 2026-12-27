using System.Security.Claims;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Kontorfish.Api.Features.RecurringTransactions.ListRecurringTransactions;

public sealed class ListRecurringTransactionsEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapGet("/recurring-transactions", async Task<Results<Ok<ListRecurringTransactionsResponse>, NotFound>> (
                Guid? workspaceId,
                ClaimsPrincipal user,
                KontorfishDbContext db,
                CancellationToken cancellationToken) =>
            {
                var response = await new ListRecurringTransactionsHandler(db)
                    .HandleAsync(user.GetUserId(), workspaceId, cancellationToken);
                return response is null ? TypedResults.NotFound() : TypedResults.Ok(response);
            })
            .WithName("ListRecurringTransactions")
            .WithTags("RecurringTransactions")
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
