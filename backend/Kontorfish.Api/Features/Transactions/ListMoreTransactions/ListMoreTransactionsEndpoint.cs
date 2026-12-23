using System.ComponentModel;
using System.Security.Claims;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;
using Kontorfish.Api.Common.Errors;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Kontorfish.Api.Features.Transactions.ListMoreTransactions;

public sealed class ListMoreTransactionsEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapGet("/accounts/{accountId:guid}/transactions/more", async Task<Results<Ok<ListMoreTransactionsResponse>, NotFound, InvalidInput>> (
                Guid accountId,
                [Description("Where the part to load starts, as the previous part of the same section returned it.")]
                string? after,
                ClaimsPrincipal user,
                KontorfishDbContext db,
                CancellationToken cancellationToken) =>
                await new ListMoreTransactionsHandler(db).HandleAsync(user.GetUserId(), accountId, after, cancellationToken))
            .WithName("ListMoreTransactions")
            .WithTags("Transactions")
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
