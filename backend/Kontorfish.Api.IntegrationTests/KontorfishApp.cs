namespace Kontorfish.Api.IntegrationTests;

// Boots the real AppHost with Postgres, the migration step, the API and the worker, but without the web app.
internal static class KontorfishApp
{
    private static readonly TimeSpan StartupTimeout = TimeSpan.FromMinutes(3);

    public static async Task<IDistributedApplicationTestingBuilder> CreateBuilderAsync(CancellationToken ct)
    {
        var builder = await DistributedApplicationTestingBuilder.CreateAsync<Projects.Kontorfish_AppHost>(
            [$"--{KontorfishResources.IncludeWebKey}=false"], ct);

        // Tests have no Aspire dashboard to receive telemetry. With an endpoint set, the API and the worker retry their
        // last export when they stop, which adds over 10 seconds to every test.
        foreach (var resource in builder.Resources.OfType<IResourceWithEnvironment>()
            .Where(r => r.Name is KontorfishResources.Api or KontorfishResources.Worker).ToList())
        {
            builder.CreateResourceBuilder(resource).WithEnvironment("OTEL_EXPORTER_OTLP_ENDPOINT", "");
        }

        return builder;
    }

    public static Task<DistributedApplication> StartAsync(CancellationToken ct) => StartAsync(_ => { }, ct);

    public static async Task<DistributedApplication> StartAsync(Action<IDistributedApplicationBuilder> configure, CancellationToken ct)
    {
        var builder = await CreateBuilderAsync(ct);
        configure(builder);
        var app = await builder.BuildAsync(ct);
        await app.StartAsync(ct).WaitAsync(StartupTimeout, ct);
        return app;
    }

    /// <summary>Makes the worker write its heartbeat to this file, as in the image.</summary>
    public static IResourceBuilder<IResourceWithEnvironment> ConfigureWorker(IDistributedApplicationBuilder builder, string heartbeatFile)
    {
        var worker = builder.Resources.OfType<IResourceWithEnvironment>().Single(r => r.Name == KontorfishResources.Worker);
        return builder.CreateResourceBuilder(worker).WithEnvironment("Kontorfish__WorkerHeartbeatFile", heartbeatFile);
    }

    public static Task WaitForHealthyAsync(DistributedApplication app, string resourceName, CancellationToken ct) =>
        app.ResourceNotifications.WaitForResourceHealthyAsync(resourceName, ct).WaitAsync(StartupTimeout, ct);

    /// <summary>A client that keeps cookies like one browser, shared with no other client.</summary>
    public static HttpClient CreateBrowser(DistributedApplication app, string api = KontorfishResources.Api) =>
        new() { BaseAddress = app.GetEndpoint(api, "http") };
}
