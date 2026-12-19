using System.Net;
using Kontorfish.Api.Common.Web;
using Kontorfish.Api.Tests.Testing;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;

namespace Kontorfish.Api.Tests.Common.Authentication;

/// <summary>Sends a request without a session to every endpoint, so an endpoint can't be left open by accident.</summary>
public sealed class OpenEndpointsTests
{
    // Adding an endpoint here opens it to everyone who can reach the instance (ADR 0010).
    private static readonly string[] OpenEndpoints =
    [
        "GET /api/health",
        "GET /api/users/exists",
        "POST /api/login",
        "POST /api/register",
    ];

    // Pages decide for themselves: the web app redirects signed-out visitors.
    private const string Pages = "GET /{**path}";

    [Fact]
    public async Task Only_the_listed_endpoints_answer_without_a_session() =>
        Assert.Equal([.. OpenEndpoints, Pages], await EndpointsOpenInAsync("Production"));

    [Fact]
    public async Task Development_also_opens_the_internal_health_endpoints() =>
        Assert.Equal([.. OpenEndpoints, "GET /alive", "GET /health", Pages], await EndpointsOpenInAsync("Development"));

    private static async Task<IEnumerable<string>> EndpointsOpenInAsync(string environment)
    {
        var ct = TestContext.Current.CancellationToken;
        await using var ssr = await StubServer.StartAsync("rendered page", ct);
        await using var api = new ApiFactory(
            new FakePostgres(),
            environment,
            settings: new() { [SsrForwarding.SsrUrlKey] = ssr.Url },
            configureServices: services => services.AddTransient<IStartupFilter, FailuresAsResponses>());
        using var http = api.CreateClient();
        var open = new List<string>();

        foreach (var endpoint in api.Services.GetRequiredService<EndpointDataSource>().Endpoints.OfType<RouteEndpoint>())
        {
            var route = "/" + endpoint.RoutePattern.RawText!.TrimStart('/');
            foreach (var method in endpoint.Metadata.GetMetadata<IHttpMethodMetadata>()?.HttpMethods ?? ["GET"])
            {
                var path = string.Join('/', route.Split('/').Select(segment => segment.StartsWith('{') ? "1" : segment));
                using var request = new HttpRequestMessage(new HttpMethod(method), new Uri(path, UriKind.Relative));
                using var response = await http.SendAsync(request, ct);
                // An endpoint that opts out could still answer 401 itself, as signing in does.
                if (response.StatusCode != HttpStatusCode.Unauthorized || endpoint.Metadata.GetMetadata<IAllowAnonymous>() is not null)
                {
                    open.Add($"{method} {route}");
                }
            }
        }

        return open.OrderBy(name => name.Contains('{', StringComparison.Ordinal))
            .ThenBy(name => !name.Contains(" /api/", StringComparison.Ordinal))
            .ThenBy(name => name, StringComparer.Ordinal);
    }

    // Endpoints get no valid input here, and the test server would rethrow what they throw.
    private sealed class FailuresAsResponses : IStartupFilter
    {
        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
        {
            app.UseExceptionHandler(failed => failed.Run(_ => Task.CompletedTask));
            next(app);
        };
    }
}
