namespace Kontorfish.Api.IntegrationTests;

/// <summary>A second worker on the same database, like the one of a second container. A test that needs it starts it.</summary>
internal static class OtherWorker
{
    public const string Name = "other-worker";

    public static void AddTo(IDistributedApplicationBuilder builder)
    {
        var database = builder.CreateResourceBuilder(
            builder.Resources.OfType<IResourceWithConnectionString>().Single(r => r.Name == KontorfishResources.Database));
        // Not AddDotnetProject, for the same reason as in OtherApi.
        builder.AddExecutable(Name, "dotnet", $"{builder.AppHostDirectory}/..", "run", "--no-build", "--no-launch-profile", "--project", "Kontorfish.Worker")
            .WithReference(database)
            .WithExplicitStart();
    }
}
