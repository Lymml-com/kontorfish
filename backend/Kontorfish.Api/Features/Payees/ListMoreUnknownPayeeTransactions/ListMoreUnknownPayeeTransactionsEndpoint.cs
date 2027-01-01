using System.ComponentModel;
using System.Security.Claims;
using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;
using Kontorfish.Api.Common.Errors;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Kontorfish.Api.Features.Payees.ListMoreUnknownPayeeTransactions;

public sealed class ListMoreUnknownPayeeTransactionsEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapGet("/payees/unknown/transactions/more", async Task<Results<Ok<ListMoreUnknownPayeeTransactionsResponse>, NotFound, InvalidInput>> (
                Guid? workspaceId,
                [Description("Where the part to load starts, as the previous part of the same section returned it.")]
                string? after,
                [Description(Period.FromDescription + " It doesn't limit upcoming transactions.")] DateOnly? from,
                [Description(Period.ToDescription + " It doesn't limit upcoming transactions.")] DateOnly? to,
                ClaimsPrincipal user,
                KontorfishDbContext db,
                CancellationToken cancellationToken) =>
                await new ListMoreUnknownPayeeTransactionsHandler(db)
                    .HandleAsync(user.GetUserId(), workspaceId, after, new Period(from, to), cancellationToken))
            .WithName("ListMoreUnknownPayeeTransactions")
            .WithTags("Payees")
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
