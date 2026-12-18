namespace Kontorfish.Api.IntegrationTests;

// Boots the real AppHost with Postgres, the migration step and the API, but without the web app.
internal static class KontorfishApp
{
    public const string Api = "api";
    public const string Migrations = "migrations";
    public const string Database = "kontorfish";
    public const string Postgres = "postgres";

    public static Task<IDistributedApplicationTestingBuilder> CreateBuilderAsync(CancellationToken ct) =>
        DistributedApplicationTestingBuilder.CreateAsync<Projects.Kontorfish_AppHost>(["--Kontorfish:IncludeWeb=false"], ct);

    public static async Task<DistributedApplication> StartAsync(CancellationToken ct)
    {
        var builder = await CreateBuilderAsync(ct);
        var app = await builder.BuildAsync(ct);
        await app.StartAsync(ct);
        return app;
    }
}
