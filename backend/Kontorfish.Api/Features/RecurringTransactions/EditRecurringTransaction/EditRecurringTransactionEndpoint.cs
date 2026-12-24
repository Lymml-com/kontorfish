using System.Security.Claims;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;

namespace Kontorfish.Api.Features.RecurringTransactions.EditRecurringTransaction;

public sealed class EditRecurringTransactionEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapPut("/recurring-transactions/{recurringTransactionId:guid}", (
                Guid recurringTransactionId,
                EditRecurringTransactionRequest request,
                ClaimsPrincipal user,
                KontorfishDbContext db,
                TimeProvider time,
                CancellationToken cancellationToken) =>
                new EditRecurringTransactionHandler(db, time)
                    .HandleAsync(user.GetUserId(), recurringTransactionId, request, cancellationToken))
            .WithName("EditRecurringTransaction")
            .WithTags("RecurringTransactions")
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
