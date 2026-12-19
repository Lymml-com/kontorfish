namespace Kontorfish.Api.IntegrationTests;

// Boots the real AppHost with Postgres, the migration step and the API, but without the web app.
internal static class KontorfishApp
{
    private static readonly TimeSpan StartupTimeout = TimeSpan.FromMinutes(3);

    public static Task<IDistributedApplicationTestingBuilder> CreateBuilderAsync(CancellationToken ct) =>
        DistributedApplicationTestingBuilder.CreateAsync<Projects.Kontorfish_AppHost>([$"--{KontorfishResources.IncludeWebKey}=false"], ct);

    public static async Task<DistributedApplication> StartAsync(CancellationToken ct)
    {
        var builder = await CreateBuilderAsync(ct);
        var app = await builder.BuildAsync(ct);
        await app.StartAsync(ct);
        return app;
    }

    /// <summary>A new instance: the migrations have run and no User exists yet.</summary>
    public static async Task<DistributedApplication> StartHealthyAsync(CancellationToken ct)
    {
        var app = await StartAsync(ct).WaitAsync(StartupTimeout, ct);
        await app.ResourceNotifications.WaitForResourceHealthyAsync(KontorfishResources.Api, ct).WaitAsync(StartupTimeout, ct);
        return app;
    }

    /// <summary>A client that keeps cookies like one browser, shared with no other client.</summary>
    public static HttpClient CreateBrowser(DistributedApplication app) =>
        new() { BaseAddress = app.GetEndpoint(KontorfishResources.Api, "http") };
}
