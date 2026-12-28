using System.ComponentModel;
using System.Security.Claims;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Kontorfish.Api.Features.Payees.GetPayeeOverview;

public sealed class GetPayeeOverviewEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapGet("/payees/{payeeId:guid}/overview", async Task<Results<Ok<GetPayeeOverviewResponse>, NotFound>> (
                Guid payeeId,
                [Description("IANA name of the User's time zone, which decides which day is today. UTC if it is missing or unknown.")]
                string? timeZone,
                ClaimsPrincipal user,
                KontorfishDbContext db,
                TimeProvider time,
                CancellationToken cancellationToken) =>
            {
                var response = await new GetPayeeOverviewHandler(db, time)
                    .HandleAsync(user.GetUserId(), payeeId, timeZone, cancellationToken);
                return response is null ? TypedResults.NotFound() : TypedResults.Ok(response);
            })
            .WithName("GetPayeeOverview")
            .WithTags("Payees")
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
