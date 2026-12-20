using System.Security.Claims;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;

namespace Kontorfish.Api.Features.Transactions.EditTransaction;

public sealed class EditTransactionEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapPut("/transactions/{transactionId:guid}", (
                Guid transactionId,
                EditTransactionRequest request,
                ClaimsPrincipal user,
                KontorfishDbContext db,
                TimeProvider time,
                CancellationToken cancellationToken) =>
                new EditTransactionHandler(db, time).HandleAsync(user.GetUserId(), transactionId, request, cancellationToken))
            .WithName("EditTransaction")
            .WithTags("Transactions")
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
