using System.ComponentModel;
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
                Guid accountId,
                [Description("IANA name of the User's time zone, which decides which day is today. UTC if it is missing or unknown.")]
                string? timeZone,
                ClaimsPrincipal user,
                KontorfishDbContext db,
                TimeProvider time,
                CancellationToken cancellationToken) =>
            {
                var response = await new ListTransactionsHandler(db, time)
                    .HandleAsync(user.GetUserId(), accountId, timeZone, cancellationToken);
                return response is null ? TypedResults.NotFound() : TypedResults.Ok(response);
            })
            .WithName("ListTransactions")
            .WithTags("Transactions")
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
