using System.ComponentModel;
using System.Security.Claims;
using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;
using Kontorfish.Api.Common.Errors;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Kontorfish.Api.Features.Payees.ListMorePayeeTransactions;

public sealed class ListMorePayeeTransactionsEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapGet("/payees/{payeeId:guid}/transactions/more", async Task<Results<Ok<ListMorePayeeTransactionsResponse>, NotFound, InvalidInput>> (
                Guid payeeId,
                [Description("Where the part to load starts, as the previous part of the same section returned it.")]
                string? after,
                [Description(Period.FromDescription + " It doesn't limit upcoming transactions.")] DateOnly? from,
                [Description(Period.ToDescription + " It doesn't limit upcoming transactions.")] DateOnly? to,
                ClaimsPrincipal user,
                KontorfishDbContext db,
                CancellationToken cancellationToken) =>
                await new ListMorePayeeTransactionsHandler(db)
                    .HandleAsync(user.GetUserId(), payeeId, after, new Period(from, to), cancellationToken))
            .WithName("ListMorePayeeTransactions")
            .WithTags("Payees")
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
