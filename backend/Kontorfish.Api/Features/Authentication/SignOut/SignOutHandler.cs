using Kontorfish.Api.Common.Authentication;
using Microsoft.AspNetCore.Identity;

namespace Kontorfish.Api.Features.Authentication.SignOut;

public sealed class SignOutHandler(SignInManager<User> signInManager)
{
    /// <summary>Deletes this browser's session cookie; sessions in other browsers stay valid.</summary>
    public Task HandleAsync() => signInManager.SignOutAsync();
}
