using System.Security.Claims;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Kontorfish.Api.Features.RecurringTransactions.GetRecurringTransaction;

public sealed class GetRecurringTransactionEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapGet(
                "/recurring-transactions/{recurringTransactionId:guid}",
                async Task<Results<Ok<GetRecurringTransactionResponse>, NotFound>> (
                    Guid recurringTransactionId,
                    ClaimsPrincipal user,
                    KontorfishDbContext db,
                    CancellationToken cancellationToken) =>
                {
                    var response = await new GetRecurringTransactionHandler(db)
                        .HandleAsync(user.GetUserId(), recurringTransactionId, cancellationToken);
                    return response is null ? TypedResults.NotFound() : TypedResults.Ok(response);
                })
            .WithName("GetRecurringTransaction")
            .WithTags("RecurringTransactions")
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
