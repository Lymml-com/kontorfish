using System.Net;
using Microsoft.AspNetCore.HttpOverrides;
using IPNetwork = System.Net.IPNetwork;

namespace Kontorfish.Api.Common.Web;

/// <summary>
/// Behind a reverse proxy that terminates TLS, <c>X-Forwarded-Proto</c> tells that the browser uses HTTPS, which
/// makes the session cookie <c>Secure</c> (ADR 0010). It is accepted from loopback and from private networks,
/// or instead of those from the proxies in <c>Kontorfish:TrustedProxies</c> (addresses and CIDR ranges, separated by
/// <c>;</c>) if that is set.
/// </summary>
public static class ForwardedProtocol
{
    public const string TrustedProxiesKey = "Kontorfish:TrustedProxies";

    // Always trusted: the SSR server passes on the page's protocol with the API calls it makes for a visitor.
    private const string Loopback = "127.0.0.0/8;::1";

    // The private ranges, which container networks use.
    private const string PrivateNetworks = "10.0.0.0/8;172.16.0.0/12;192.168.0.0/16;fc00::/7";

    public static IServiceCollection AddForwardedProtocol(this IServiceCollection services)
    {
        services.AddOptions<ForwardedHeadersOptions>().Configure<IConfiguration>((options, configuration) =>
        {
            // Not X-Forwarded-Host: it would replace the Host that AllowedHosts has already checked.
            options.ForwardedHeaders = ForwardedHeaders.XForwardedProto;
            options.KnownProxies.Clear();
            options.KnownIPNetworks.Clear();

            var trusted = Split(configuration[TrustedProxiesKey]);
            foreach (var proxy in Split(Loopback).Concat(trusted.Length > 0 ? trusted : Split(PrivateNetworks)))
            {
                Trust(options, proxy);
            }
        });
        return services.AddTransient<IStartupFilter, ForwardedHeadersFirst>();
    }

    private static string[] Split(string? proxies) =>
        proxies?.Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries) ?? [];

    private static void Trust(ForwardedHeadersOptions options, string proxy)
    {
        if (IPAddress.TryParse(proxy, out var address))
        {
            options.KnownProxies.Add(address);
        }
        else if (IPNetwork.TryParse(proxy, out var network))
        {
            options.KnownIPNetworks.Add(network);
        }
        else
        {
            throw new InvalidOperationException(
                $"{TrustedProxiesKey}: '{proxy}' is not an IP address or a CIDR range such as 203.0.113.0/24.");
        }
    }

    // WebApplication runs authentication before the middleware added in Program.cs, but after a startup filter's.
    private sealed class ForwardedHeadersFirst : IStartupFilter
    {
        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
        {
            app.UseForwardedHeaders();
            next(app);
        };
    }
}
