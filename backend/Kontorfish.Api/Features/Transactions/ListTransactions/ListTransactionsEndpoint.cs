using System.Security.Claims;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Kontorfish.Api.Features.Transactions.ListTransactions;

public sealed class ListTransactionsEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapGet("/accounts/{accountId:guid}/transactions", async Task<Results<Ok<ListTransactionsResponse>, NotFound>> (
                Guid accountId, ClaimsPrincipal user, KontorfishDbContext db, CancellationToken cancellationToken) =>
            {
                var response = await new ListTransactionsHandler(db).HandleAsync(user.GetUserId(), accountId, cancellationToken);
                return response is null ? TypedResults.NotFound() : TypedResults.Ok(response);
            })
            .WithName("ListTransactions")
            .WithTags("Transactions")
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
