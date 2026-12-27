using System.Security.Claims;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;

namespace Kontorfish.Api.Features.RecurringTransactions.CreateRecurringTransaction;

public sealed class CreateRecurringTransactionEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapPost("/accounts/{accountId:guid}/recurring-transactions", (
                Guid accountId,
                CreateRecurringTransactionRequest request,
                ClaimsPrincipal user,
                KontorfishDbContext db,
                TimeProvider time,
                CancellationToken cancellationToken) =>
                new CreateRecurringTransactionHandler(db, time)
                    .HandleAsync(user.GetUserId(), accountId, request, cancellationToken))
            .WithName("CreateRecurringTransaction")
            .WithTags("RecurringTransactions")
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
