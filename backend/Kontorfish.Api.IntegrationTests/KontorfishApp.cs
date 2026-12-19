namespace Kontorfish.Api.IntegrationTests;

// Boots the real AppHost with Postgres, the migration step and the API, but without the web app.
internal static class KontorfishApp
{
    private static readonly TimeSpan StartupTimeout = TimeSpan.FromMinutes(3);

    public static async Task<IDistributedApplicationTestingBuilder> CreateBuilderAsync(CancellationToken ct)
    {
        var builder = await DistributedApplicationTestingBuilder.CreateAsync<Projects.Kontorfish_AppHost>(
            [$"--{KontorfishResources.IncludeWebKey}=false"], ct);

        // Tests have no Aspire dashboard to receive telemetry. With an endpoint set, the API retries its last export
        // when it stops, which adds over 10 seconds to every test.
        var api = builder.Resources.OfType<IResourceWithEnvironment>().Single(r => r.Name == KontorfishResources.Api);
        builder.CreateResourceBuilder(api).WithEnvironment("OTEL_EXPORTER_OTLP_ENDPOINT", "");
        return builder;
    }

    public static Task<DistributedApplication> StartAsync(CancellationToken ct) => StartAsync(_ => { }, ct);

    public static async Task<DistributedApplication> StartAsync(Action<IDistributedApplicationBuilder> configure, CancellationToken ct)
    {
        var builder = await CreateBuilderAsync(ct);
        configure(builder);
        var app = await builder.BuildAsync(ct);
        await app.StartAsync(ct);
        return app;
    }

    /// <summary>A new instance: the migrations have run and no User exists yet.</summary>
    public static Task<DistributedApplication> StartHealthyAsync(CancellationToken ct) => StartHealthyAsync(_ => { }, ct);

    /// <summary>A new instance with resources that the test adds.</summary>
    public static async Task<DistributedApplication> StartHealthyAsync(Action<IDistributedApplicationBuilder> configure, CancellationToken ct)
    {
        var app = await StartAsync(configure, ct).WaitAsync(StartupTimeout, ct);
        await WaitForHealthyAsync(app, KontorfishResources.Api, ct);
        return app;
    }

    public static Task WaitForHealthyAsync(DistributedApplication app, string resourceName, CancellationToken ct) =>
        app.ResourceNotifications.WaitForResourceHealthyAsync(resourceName, ct).WaitAsync(StartupTimeout, ct);

    /// <summary>A client that keeps cookies like one browser, shared with no other client.</summary>
    public static HttpClient CreateBrowser(DistributedApplication app, string api = KontorfishResources.Api) =>
        new() { BaseAddress = app.GetEndpoint(api, "http") };
}
