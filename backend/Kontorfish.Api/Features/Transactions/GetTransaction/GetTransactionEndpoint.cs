using System.Security.Claims;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Kontorfish.Api.Features.Transactions.GetTransaction;

public sealed class GetTransactionEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapGet("/transactions/{transactionId:guid}", async Task<Results<Ok<GetTransactionResponse>, NotFound>> (
                Guid transactionId, ClaimsPrincipal user, KontorfishDbContext db, CancellationToken cancellationToken) =>
            {
                var response = await new GetTransactionHandler(db).HandleAsync(user.GetUserId(), transactionId, cancellationToken);
                return response is null ? TypedResults.NotFound() : TypedResults.Ok(response);
            })
            .WithName("GetTransaction")
            .WithTags("Transactions")
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
