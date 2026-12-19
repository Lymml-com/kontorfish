using Yarp.ReverseProxy.Transforms;

namespace Kontorfish.Api.Common.Web;

/// <summary>
/// ADR 0004: the API owns the only exposed port and forwards every path outside <c>/api</c> to the
/// Angular SSR server on localhost. Forwarding is on only when <c>Kontorfish:SsrUrl</c> is set (the image sets it).
/// </summary>
public static class SsrForwarding
{
    public const string SsrUrlKey = "Kontorfish:SsrUrl";

    public static IServiceCollection AddSsrForwarding(this IServiceCollection services) => services.AddHttpForwarder();

    public static IEndpointRouteBuilder MapSsrForwarding(this IEndpointRouteBuilder app, IConfiguration configuration)
    {
        var ssrUrl = configuration[SsrUrlKey];
        if (!string.IsNullOrWhiteSpace(ssrUrl))
        {
            // Keep the browser's Host, so SSR sees the page's real origin and its transfer cache matches.
            app.MapForwarder("/{**path}", ssrUrl, transforms => transforms.AddOriginalHost())
                // The web app redirects signed-out visitors itself, and its scripts and styles must load before signing in.
                .AllowAnonymous();
        }

        return app;
    }
}
