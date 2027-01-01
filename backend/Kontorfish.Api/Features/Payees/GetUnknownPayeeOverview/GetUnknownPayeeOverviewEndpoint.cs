using System.ComponentModel;
using System.Security.Claims;
using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;
using Kontorfish.Api.Common.Errors;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Kontorfish.Api.Features.Payees.GetUnknownPayeeOverview;

public sealed class GetUnknownPayeeOverviewEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapGet("/payees/unknown/overview", async Task<Results<Ok<GetUnknownPayeeOverviewResponse>, NotFound, InvalidInput>> (
                Guid? workspaceId,
                [Description("IANA name of the User's time zone, which decides which day is today. UTC if it is missing or unknown.")]
                string? timeZone,
                [Description(Period.FromDescription)] DateOnly? from,
                [Description(Period.ToDescription)] DateOnly? to,
                ClaimsPrincipal user,
                KontorfishDbContext db,
                TimeProvider time,
                CancellationToken cancellationToken) =>
                await new GetUnknownPayeeOverviewHandler(db, time)
                    .HandleAsync(user.GetUserId(), workspaceId, timeZone, new Period(from, to), cancellationToken))
            .WithName("GetUnknownPayeeOverview")
            .WithTags("Payees")
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
