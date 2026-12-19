using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net;
using Kontorfish.Api.Tests.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using OpenTelemetry;
using OpenTelemetry.Trace;

namespace Kontorfish.Api.Tests.ServiceDefaults;

/// <summary>What <c>Kontorfish.ServiceDefaults</c> adds to the API.</summary>
public sealed class ServiceDefaultsTests
{
    [Theory]
    [InlineData("/health")]
    [InlineData("/alive")]
    public async Task Internal_health_endpoints_exist_only_in_development(string path)
    {
        Assert.Equal(HttpStatusCode.OK, await GetStatusAsync("Development", path));
        // Like every path that doesn't exist, without a session.
        Assert.Equal(HttpStatusCode.Unauthorized, await GetStatusAsync("Production", path));
    }

    [Fact]
    public async Task A_failing_dependency_makes_the_api_unhealthy_but_not_dead()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var api = new ApiFactory(
            environment: "Development",
            configureServices: services => services.AddHealthChecks().AddCheck("dependency", () => HealthCheckResult.Unhealthy()));
        using var http = api.CreateClient();

        using var health = await http.GetAsync(new Uri("/health", UriKind.Relative), ct);
        using var alive = await http.GetAsync(new Uri("/alive", UriKind.Relative), ct);

        Assert.Equal(HttpStatusCode.ServiceUnavailable, health.StatusCode);
        Assert.Equal(HttpStatusCode.OK, alive.StatusCode);
    }

    [Fact]
    public async Task Traces_requests_except_the_internal_health_checks()
    {
        var ct = TestContext.Current.CancellationToken;
        var spans = new RecordingProcessor();
        await using var api = new ApiFactory(
            environment: "Development",
            configureServices: services => services.ConfigureOpenTelemetryTracerProvider(tracing => tracing.AddProcessor(spans)));
        using var http = api.CreateClient();

        foreach (var path in new[] { "/health", "/alive", "/api/traced" })
        {
            using var response = await http.GetAsync(new Uri(path, UriKind.Relative), ct);
        }

        // A span can end just after its response arrives, and disposing the API doesn't wait for it.
        for (var attempt = 0; attempt < 500 && !spans.ServerPaths.Contains("/api/traced"); attempt++)
        {
            await Task.Delay(TimeSpan.FromMilliseconds(20), ct);
        }

        Assert.Contains("/api/traced", spans.ServerPaths);
        Assert.DoesNotContain("/health", spans.ServerPaths);
        Assert.DoesNotContain("/alive", spans.ServerPaths);
    }

    private static async Task<HttpStatusCode> GetStatusAsync(string environment, string path)
    {
        await using var api = new ApiFactory(environment: environment);
        using var http = api.CreateClient();
        using var response = await http.GetAsync(new Uri(path, UriKind.Relative), TestContext.Current.CancellationToken);
        return response.StatusCode;
    }

    /// <summary>Also sees requests to the API in tests that run in parallel: tracing listens to the whole process.</summary>
    private sealed class RecordingProcessor : BaseProcessor<Activity>
    {
        private readonly ConcurrentQueue<string?> _serverPaths = new();

        public IEnumerable<string?> ServerPaths => _serverPaths;

        public override void OnEnd(Activity data)
        {
            if (data.Kind == ActivityKind.Server)
            {
                _serverPaths.Enqueue(data.GetTagItem("url.path") as string);
            }
        }
    }
}
