using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net;
using Kontorfish.Api.Tests.Testing;
using Microsoft.Extensions.DependencyInjection;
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
        Assert.Equal(HttpStatusCode.NotFound, await GetStatusAsync("Production", path));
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

        // A span can end just after its response arrives; disposing the API stops all requests first.
        await api.DisposeAsync();
        Assert.Contains("/api/traced", spans.ServerPaths);
        Assert.DoesNotContain("/health", spans.ServerPaths);
        Assert.DoesNotContain("/alive", spans.ServerPaths);
    }

    [Fact]
    public async Task Sends_telemetry_to_the_configured_OTLP_endpoint()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var collector = await StubServer.StartAsync("", ct);
        await using var api = new ApiFactory(settings: new()
        {
            ["OTEL_EXPORTER_OTLP_ENDPOINT"] = collector.Url,
            ["OTEL_EXPORTER_OTLP_PROTOCOL"] = "http/protobuf",
            ["OTEL_BSP_SCHEDULE_DELAY"] = "50",
        });
        using var http = api.CreateClient();
        using var response = await http.GetAsync(new Uri("/api/unknown", UriKind.Relative), ct);

        await collector.WaitForRequestAsync("/v1/traces", ct);
    }

    [Fact]
    public async Task Http_clients_resolve_service_names_from_configuration()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var service = await StubServer.StartAsync("found", ct);
        await using var api = new ApiFactory(settings: new() { ["services:rates:http:0"] = service.Url });
        using var http = api.Services.GetRequiredService<IHttpClientFactory>().CreateClient();

        Assert.Equal("found", await http.GetStringAsync(new Uri("http://rates/today"), ct));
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
