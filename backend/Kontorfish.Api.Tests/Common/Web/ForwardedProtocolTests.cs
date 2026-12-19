using System.Net;
using Kontorfish.Api.Common.Web;
using Kontorfish.Api.Tests.Testing;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;

namespace Kontorfish.Api.Tests.Common.Web;

// Observed through the protocol and host the SSR server gets to see.
public sealed class ForwardedProtocolTests
{
    [Theory]
    [InlineData("172.18.0.5")]
    [InlineData("::ffff:172.18.0.5")]
    [InlineData("192.168.1.20")]
    [InlineData("10.0.0.9")]
    [InlineData("127.0.0.1")]
    [InlineData("::1")]
    [InlineData("fd12:3456::5")]
    public async Task Accepts_the_protocol_from_a_proxy_in_a_private_network(string proxy) =>
        Assert.Equal("https", await ProtocolSeenByPagesAsync(proxy));

    [Theory]
    [InlineData("203.0.113.7")]
    [InlineData("172.32.0.1")]
    [InlineData("2001:db8::7")]
    public async Task Ignores_the_protocol_from_a_public_address(string client) =>
        Assert.Equal("http", await ProtocolSeenByPagesAsync(client));

    [Theory]
    [InlineData("203.0.113.7", "https")]
    [InlineData("198.51.100.200", "https")]
    // The SSR server calls the API from loopback and passes on the page's protocol.
    [InlineData("127.0.0.1", "https")]
    [InlineData("::1", "https")]
    [InlineData("203.0.113.8", "http")]
    [InlineData("172.18.0.5", "http")]
    public async Task Accepts_the_protocol_only_from_the_trusted_proxies_and_loopback_once_they_are_set(string sender, string expected) =>
        Assert.Equal(expected, await ProtocolSeenByPagesAsync(sender, trustedProxies: "203.0.113.7; 198.51.100.0/24"));

    [Theory]
    [InlineData("")]
    [InlineData(" ; ")]
    public async Task Trusts_private_networks_only_when_the_trusted_proxies_are_blank(string trustedProxies)
    {
        Assert.Equal("https", await ProtocolSeenByPagesAsync("172.18.0.5", trustedProxies));
        Assert.Equal("http", await ProtocolSeenByPagesAsync("203.0.113.7", trustedProxies));
    }

    [Fact]
    public void Refuses_to_start_with_an_invalid_trusted_proxy()
    {
        using var api = new ApiFactory(settings: new() { [ForwardedProtocol.TrustedProxiesKey] = "traefik" });

        var exception = Assert.Throws<InvalidOperationException>(() => api.CreateClient());

        Assert.Contains("'traefik'", exception.Message, StringComparison.Ordinal);
        Assert.Contains(ForwardedProtocol.TrustedProxiesKey, exception.Message, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Ignores_a_forwarded_host_because_AllowedHosts_has_not_checked_it()
    {
        var request = await PageRequestAsync("172.18.0.5", trustedProxies: null);

        Assert.Equal("finance.example", request.Host);
    }

    private static async Task<string> ProtocolSeenByPagesAsync(string sender, string? trustedProxies = null) =>
        (await PageRequestAsync(sender, trustedProxies)).Protocol;

    private static async Task<(string Protocol, string Host, string Path)> PageRequestAsync(string sender, string? trustedProxies)
    {
        var ct = TestContext.Current.CancellationToken;
        await using var ssr = await StubServer.StartAsync("rendered page", ct);
        await using var api = new ApiFactory(
            settings: new() { [SsrForwarding.SsrUrlKey] = ssr.Url, [ForwardedProtocol.TrustedProxiesKey] = trustedProxies ?? "" },
            configureServices: services => services.Insert(0, ServiceDescriptor.Singleton<IStartupFilter>(new SentFrom(sender))));
        using var http = api.CreateClient();
        http.BaseAddress = new Uri("http://finance.example");
        http.DefaultRequestHeaders.Add("X-Forwarded-Proto", "https");
        http.DefaultRequestHeaders.Add("X-Forwarded-Host", "evil.example");

        using var response = await http.GetAsync(new Uri("/", UriKind.Relative), ct);

        return Assert.Single(ssr.Requests);
    }

    // The in-memory server has no connection, so requests would have no sender.
    private sealed class SentFrom(string address) : IStartupFilter
    {
        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
        {
            app.Use((context, following) =>
            {
                context.Connection.RemoteIpAddress = IPAddress.Parse(address);
                return following(context);
            });
            next(app);
        };
    }
}
