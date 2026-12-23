using System.Security.Claims;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;

namespace Kontorfish.Api.Features.Transactions.CreateTransaction;

public sealed class CreateTransactionEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapPost("/accounts/{accountId:guid}/transactions", (
                Guid accountId,
                CreateTransactionRequest request,
                ClaimsPrincipal user,
                KontorfishDbContext db,
                TimeProvider time,
                CancellationToken cancellationToken) =>
                new CreateTransactionHandler(db, time).HandleAsync(user.GetUserId(), accountId, request, cancellationToken))
            .WithName("CreateTransaction")
            .WithTags("Transactions")
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
