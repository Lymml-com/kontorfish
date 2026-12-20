using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Endpoints;
using Kontorfish.Api.Common.Errors;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http.Metadata;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;

namespace Kontorfish.Api.Common.Authentication;

/// <summary>ASP.NET Core Identity with its ready-made endpoints under <c>/api</c> (ADR 0010).</summary>
public static class AuthenticationSetup
{
    private const string RegisterPath = $"{EndpointDiscovery.ApiPrefix}/register";
    private const string LoginPath = $"{EndpointDiscovery.ApiPrefix}/login";

    public static IServiceCollection AddKontorfishAuthentication(this IServiceCollection services)
    {
        // Every endpoint needs a session unless it opts out with AllowAnonymous.
        services.AddAuthorizationBuilder()
            .SetFallbackPolicy(new AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build());
        services.AddIdentityApiEndpoints<User>(options =>
            {
                options.User.RequireUniqueEmail = true;
                // The user name is the email address; Identity's default would reject one with an apostrophe or an umlaut.
                options.User.AllowedUserNameCharacters = "";

                options.Password.RequiredLength = 15;
                options.Password.RequiredUniqueChars = 0;
                options.Password.RequireDigit = false;
                options.Password.RequireLowercase = false;
                options.Password.RequireUppercase = false;
                options.Password.RequireNonAlphanumeric = false;

                options.Lockout.MaxFailedAccessAttempts = 5;
                options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(5);
            })
            .AddEntityFrameworkStores<KontorfishDbContext>()
            .AddUserManager<AtomicLockoutUserManager>()
            .AddSignInManager<DiscreetSignInManager>()
            .AddUserValidator<EmailMaximumLengthValidator>()
            .AddPasswordValidator<PasswordMaximumLengthValidator>();
        // OWASP's minimum for PBKDF2-HMAC-SHA512, the algorithm Identity uses; its default is 100,000.
        services.Configure<PasswordHasherOptions>(options => options.IterationCount = 220_000);
        services.ConfigureApplicationCookie(options =>
        {
            options.ExpireTimeSpan = TimeSpan.FromDays(30);
            options.SlidingExpiration = true;
        });
        return services;
    }

    public static IEndpointRouteBuilder MapIdentityEndpoints(this IEndpointRouteBuilder app)
    {
        var identity = app.MapGroup(EndpointDiscovery.ApiPrefix)
            .WithTags("Authentication")
            .MapIdentityApi<User>();
        identity.Add(endpoint =>
        {
            // The others that Identity leaves open (refresh, confirming the address, resetting the password) need
            // tokens or email, which Kontorfish doesn't use before signing in.
            if (endpoint is RouteEndpointBuilder { RoutePattern.RawText: RegisterPath or LoginPath })
            {
                endpoint.Metadata.Add(new AllowAnonymousAttribute());
            }

            if (endpoint is RouteEndpointBuilder { RoutePattern.RawText: RegisterPath })
            {
                endpoint.Metadata.Add(new ProducesResponseTypeMetadata(
                    StatusCodes.Status403Forbidden, typeof(ProblemDetails), ["application/problem+json"]));
                endpoint.FilterFactories.Add((_, next) => context => new FirstSignUpFilter().InvokeAsync(context, next));
            }
        });
        // Only now has Identity declared its own 400, which FirstSignUpFilter replaces.
        identity.Finally(endpoint =>
        {
            if (endpoint is RouteEndpointBuilder { RoutePattern.RawText: RegisterPath })
            {
                foreach (var badRequest in endpoint.Metadata.OfType<IProducesResponseTypeMetadata>()
                    .Where(response => response.StatusCode == StatusCodes.Status400BadRequest).ToList())
                {
                    endpoint.Metadata.Remove(badRequest);
                }

                endpoint.Metadata.Add(InvalidInput.ResponseMetadata);
            }
        });
        return app;
    }
}
