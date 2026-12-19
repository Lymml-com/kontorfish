using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Endpoints;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;

namespace Kontorfish.Api.Features.Authentication.SignOut;

public sealed class SignOutEndpoint : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapPost("/sign-out", async ([FromBody] SignOutRequest _, SignInManager<User> signInManager) =>
            {
                await new SignOutHandler(signInManager).HandleAsync();
                return TypedResults.NoContent();
            })
            .WithName("SignOut")
            .WithTags("Authentication")
            // Without a session there is nothing to end, and the answer must not delete the cookie (see SignOutRequest).
            .RequireAuthorization()
            .Produces(StatusCodes.Status204NoContent)
            .Produces(StatusCodes.Status401Unauthorized);
    }
}
