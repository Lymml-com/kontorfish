using System.Security.Claims;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;

namespace Kontorfish.Api.Features.RecurringTransactions.DeleteRecurringTransaction;

public sealed class DeleteRecurringTransactionEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapDelete("/recurring-transactions/{recurringTransactionId:guid}", (
                Guid recurringTransactionId,
                uint version,
                ClaimsPrincipal user,
                KontorfishDbContext db,
                CancellationToken cancellationToken) =>
                new DeleteRecurringTransactionHandler(db).HandleAsync(
                    user.GetUserId(), recurringTransactionId, version, cancellationToken))
            .WithName("DeleteRecurringTransaction")
            .WithTags("RecurringTransactions")
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
