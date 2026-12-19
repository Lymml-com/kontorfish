namespace Kontorfish.Api.IntegrationTests;

/// <summary>
/// A second API on the same database. It shares nothing else with the first, like a second or a recreated container:
/// by default, Data Protection keeps its keys below LOCALAPPDATA and ties them to the content root.
/// </summary>
internal sealed class OtherApi : IDisposable
{
    public const string Name = "other-api";

    private readonly DirectoryInfo _files = Directory.CreateTempSubdirectory();

    public void AddTo(IDistributedApplicationBuilder builder)
    {
        var database = builder.CreateResourceBuilder(
            builder.Resources.OfType<IResourceWithConnectionString>().Single(r => r.Name == KontorfishResources.Database));
        var migrations = builder.CreateResourceBuilder(builder.Resources.Single(r => r.Name == KontorfishResources.Migrations));
        // Not AddDotnetProject: Aspire builds a project once per call, and fails when a test adds the second one.
        builder.AddExecutable(Name, "dotnet", $"{builder.AppHostDirectory}/..", "run", "--no-build", "--no-launch-profile", "--project", "Kontorfish.Api")
            .WithHttpEndpoint(env: "ASPNETCORE_HTTP_PORTS")
            .WithReference(database)
            .WithEnvironment("LOCALAPPDATA", _files.FullName)
            .WithEnvironment("ASPNETCORE_CONTENTROOT", _files.FullName)
            .WaitForCompletion(migrations)
            .WithHttpHealthCheck("/api/health");
    }

    public void Dispose() => _files.Delete(recursive: true);
}
