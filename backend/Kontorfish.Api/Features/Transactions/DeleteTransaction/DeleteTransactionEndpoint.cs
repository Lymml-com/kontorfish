using System.ComponentModel;
using System.Security.Claims;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;

namespace Kontorfish.Api.Features.Transactions.DeleteTransaction;

public sealed class DeleteTransactionEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapDelete("/transactions/{transactionId:guid}", (
                Guid transactionId,
                uint version,
                [Description("The otherVersion that was read with it, if it is one side of a transfer. The other side is deleted, too.")]
                uint? otherVersion,
                ClaimsPrincipal user,
                KontorfishDbContext db,
                CancellationToken cancellationToken) =>
                new DeleteTransactionHandler(db).HandleAsync(user.GetUserId(), transactionId, version, otherVersion, cancellationToken))
            .WithName("DeleteTransaction")
            .WithTags("Transactions")
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
