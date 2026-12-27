using System.ComponentModel;
using System.Security.Claims;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Kontorfish.Api.Features.Accounts.ListAccounts;

public sealed class ListAccountsEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapGet("/accounts", async Task<Results<Ok<ListAccountsResponse>, NotFound>> (
                Guid? workspaceId,
                [Description("IANA name of the User's time zone, which decides which day is today. UTC if it is missing or unknown.")]
                string? timeZone,
                ClaimsPrincipal user,
                KontorfishDbContext db,
                TimeProvider time,
                CancellationToken cancellationToken) =>
            {
                var response = await new ListAccountsHandler(db, time)
                    .HandleAsync(user.GetUserId(), workspaceId, timeZone, cancellationToken);
                return response is null ? TypedResults.NotFound() : TypedResults.Ok(response);
            })
            .WithName("ListAccounts")
            .WithTags("Accounts", "Transactions", "RecurringTransactions")
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
