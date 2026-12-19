using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Options;

namespace Kontorfish.Api.Tests.Testing;

/// <summary>Sessions for tests without a database, where nobody can sign in.</summary>
internal static class Session
{
    /// <summary>The real validator looks the User up in the database.</summary>
    public static void AcceptEvery(IServiceCollection services) =>
        services.Replace(ServiceDescriptor.Scoped<ISecurityStampValidator, AcceptEverySession>());

    /// <summary>The <c>Cookie</c> header of a browser with a session.</summary>
    public static string Cookie(ApiFactory api, DateTimeOffset issued, DateTimeOffset expires)
    {
        var options = api.Services.GetRequiredService<IOptionsMonitor<CookieAuthenticationOptions>>()
            .Get(IdentityConstants.ApplicationScheme);
        var ticket = new AuthenticationTicket(
            new ClaimsPrincipal(new ClaimsIdentity(IdentityConstants.ApplicationScheme)),
            new AuthenticationProperties { IsPersistent = true, IssuedUtc = issued, ExpiresUtc = expires },
            IdentityConstants.ApplicationScheme);
        return $"{options.Cookie.Name}={options.TicketDataFormat.Protect(ticket)}";
    }

    private sealed class AcceptEverySession : ISecurityStampValidator
    {
        public Task ValidateAsync(CookieValidatePrincipalContext context) => Task.CompletedTask;
    }
}
