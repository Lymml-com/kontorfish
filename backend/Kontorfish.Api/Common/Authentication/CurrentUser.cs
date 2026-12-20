using System.Security.Claims;

namespace Kontorfish.Api.Common.Authentication;

public static class CurrentUser
{
    /// <summary>The ID of the signed-in User. Only for endpoints that need a session.</summary>
    public static Guid GetUserId(this ClaimsPrincipal user) =>
        Guid.Parse(user.FindFirstValue(ClaimTypes.NameIdentifier)!);
}
