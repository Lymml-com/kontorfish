using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net;
using Kontorfish.Api.Tests.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using Microsoft.Extensions.Http.Resilience;
using Microsoft.Extensions.Logging;
using OpenTelemetry;
using OpenTelemetry.Logs;
using OpenTelemetry.Metrics;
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

    [Fact]
    public async Task Measures_requests_outgoing_calls_and_the_runtime()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var service = await StubServer.StartAsync("found", ct);
        using var metrics = new MetricNameExporter();
        using var reader = new BaseExportingMetricReader(metrics);
        await using var api = new ApiFactory(
            configureServices: services => services.ConfigureOpenTelemetryMeterProvider(metering => metering.AddReader(reader)));
        using var http = api.CreateClient();
        using var response = await http.GetAsync(new Uri("/api/unknown", UriKind.Relative), ct);
        using var client = api.Services.GetRequiredService<IHttpClientFactory>().CreateClient();
        await client.GetStringAsync(new Uri(service.Url), ct);

        // A request is measured just after its response arrives, so the first collection can miss it.
        string[] expected = ["http.server.request.duration", "http.client.request.duration", "dotnet.process.memory.working_set"];
        var provider = api.Services.GetRequiredService<MeterProvider>();
        for (var attempt = 0; attempt < 100 && expected.Except(metrics.Names).Any(); attempt++)
        {
            await Task.Delay(TimeSpan.FromMilliseconds(20), ct);
            provider.ForceFlush();
        }

        Assert.Empty(expected.Except(metrics.Names));
    }

    [Fact]
    public async Task Exports_logs_with_their_message_and_scopes()
    {
        var logs = new RecordingLogProcessor();
        await using var api = new ApiFactory(
            configureServices: services => services.ConfigureOpenTelemetryLoggerProvider(logging => logging.AddProcessor(logs)));
        var logger = api.Services.GetRequiredService<ILoggerFactory>().CreateLogger("Import");

        using (logger.BeginScope("statement 7"))
        {
#pragma warning disable CA1848, CA1873 // A one-off log call needs no LoggerMessage delegate.
            logger.LogWarning("Skipped {Count} rows", 3);
#pragma warning restore CA1848, CA1873
        }

        Assert.Contains(("Skipped 3 rows", "statement 7"), logs.Records);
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

    [Fact]
    public async Task Http_clients_retry_when_a_service_fails_for_a_moment()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var service = await StubServer.StartAsync("found", ct, failures: 1);
        await using var api = new ApiFactory(
            configureServices: services => services.ConfigureAll<HttpStandardResilienceOptions>(
                options => options.Retry.Delay = TimeSpan.FromMilliseconds(1)));
        using var http = api.Services.GetRequiredService<IHttpClientFactory>().CreateClient();

        Assert.Equal("found", await http.GetStringAsync(new Uri(service.Url), ct));
        Assert.Equal(2, service.Requests.Count);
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

    private sealed class MetricNameExporter : BaseExporter<Metric>
    {
        private readonly ConcurrentQueue<string> _names = new();

        public IEnumerable<string> Names => _names;

        public override ExportResult Export(in Batch<Metric> batch)
        {
            foreach (var metric in batch)
            {
                _names.Enqueue(metric.Name);
            }

            return ExportResult.Success;
        }
    }

    private sealed class RecordingLogProcessor : BaseProcessor<LogRecord>
    {
        private readonly ConcurrentQueue<(string? Message, string Scopes)> _records = new();

        public IEnumerable<(string? Message, string Scopes)> Records => _records;

        // Read here, because the record and its scopes are reused after this call.
        public override void OnEnd(LogRecord data)
        {
            var scopes = new List<string?>();
            data.ForEachScope((scope, all) => all.Add(scope.Scope?.ToString()), scopes);
            _records.Enqueue((data.FormattedMessage, string.Join(", ", scopes)));
        }
    }
}
