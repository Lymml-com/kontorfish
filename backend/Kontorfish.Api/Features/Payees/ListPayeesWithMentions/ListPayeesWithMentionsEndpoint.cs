using System.ComponentModel;
using System.Security.Claims;
using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;
using Kontorfish.Api.Common.Errors;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Kontorfish.Api.Features.Payees.ListPayeesWithMentions;

public sealed class ListPayeesWithMentionsEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapGet("/payees/with-mentions", async Task<Results<Ok<ListPayeesWithMentionsResponse>, NotFound, InvalidInput>> (
                Guid? workspaceId,
                [Description("IANA name of the User's time zone, which decides which day is today. UTC if it is missing or unknown.")]
                string? timeZone,
                [Description(Period.FromDescription)] DateOnly? from,
                [Description(Period.ToDescription)] DateOnly? to,
                ClaimsPrincipal user,
                KontorfishDbContext db,
                TimeProvider time,
                CancellationToken cancellationToken) =>
                await new ListPayeesWithMentionsHandler(db, time)
                    .HandleAsync(user.GetUserId(), workspaceId, timeZone, new Period(from, to), cancellationToken))
            .WithName("ListPayeesWithMentions")
            .WithTags("Payees")
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
