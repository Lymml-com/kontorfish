namespace Kontorfish.Api.IntegrationTests;

// Boots the real AppHost with Postgres, the migration step and the API, but without the web app.
internal static class KontorfishApp
{
    private static readonly TimeSpan StartupTimeout = TimeSpan.FromMinutes(3);

    public static Task<IDistributedApplicationTestingBuilder> CreateBuilderAsync(CancellationToken ct) =>
        DistributedApplicationTestingBuilder.CreateAsync<Projects.Kontorfish_AppHost>([$"--{KontorfishResources.IncludeWebKey}=false"], ct);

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
