using System.Globalization;
using System.Security.Claims;
using Kontorfish.Api.Tests.Testing;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Options;

namespace Kontorfish.Api.Tests.Common.Authentication;

public sealed class SessionRenewalTests
{
    [Fact]
    public async Task Using_a_session_after_half_its_30_days_renews_it_for_another_30()
    {
        var now = DateTimeOffset.UtcNow;
        // The real validator looks the User up in the database.
        await using var api = new ApiFactory(configureServices: services =>
            services.Replace(ServiceDescriptor.Scoped<ISecurityStampValidator, AcceptEverySession>()));
        using var http = api.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Get, new Uri("/api/any", UriKind.Relative));
        request.Headers.Add("Cookie", SessionCookie(api, issued: now.AddDays(-16), expires: now.AddDays(14)));

        using var response = await http.SendAsync(request, TestContext.Current.CancellationToken);

        var setCookie = Assert.Single(response.Headers.GetValues("Set-Cookie"));
        var expires = setCookie.Split("; ").Single(part => part.StartsWith("expires=", StringComparison.Ordinal))["expires=".Length..];
        Assert.Equal(now.AddDays(30), DateTimeOffset.Parse(expires, CultureInfo.InvariantCulture), TimeSpan.FromMinutes(1));
    }

    private static string SessionCookie(ApiFactory api, DateTimeOffset issued, DateTimeOffset expires)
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
