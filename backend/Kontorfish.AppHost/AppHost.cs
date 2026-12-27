using System.Net.NetworkInformation;
using Kontorfish.AppHost;

var builder = DistributedApplication.CreateBuilder(args);

var postgres = builder.AddPostgres(KontorfishResources.Postgres);
var database = postgres.AddDatabase(KontorfishResources.Database);

// The migration step is the same EF Core migration bundle the container runs (ADR 0004):
// built first, then run against the database. The API starts only once it has exited with code 0.
var backendDirectory = builder.AppHostDirectory + "/..";
var bundlePath = Path.GetFullPath(Path.Combine(
    backendDirectory, "Kontorfish.Api", "bin", "efbundle", OperatingSystem.IsWindows() ? "efbundle.exe" : "efbundle"));

var migrationsBundle = builder.AddExecutable(
        KontorfishResources.MigrationsBundle,
        "dotnet",
        backendDirectory,
        "ef", "migrations", "bundle",
        "--project", "Kontorfish.Api",
        "--startup-project", "Kontorfish.Api",
        "--output", bundlePath,
        "--force");

var migrations = builder.AddExecutable(KontorfishResources.Migrations, bundlePath, backendDirectory)
    .WithReference(database)
    .WaitFor(database)
    .WaitForCompletion(migrationsBundle);

var api = builder.AddDotnetProject(KontorfishResources.Api, "../Kontorfish.Api/Kontorfish.Api.csproj")
    .WithReference(database)
    .WaitFor(database)
    .WaitForCompletion(migrations)
    .WithHttpHealthCheck("/api/health");

builder.AddDotnetProject(KontorfishResources.Worker, "../Kontorfish.Worker/Kontorfish.Worker.csproj")
    .WithReference(database)
    .WaitFor(database)
    .WaitForCompletion(migrations);

// Both build the API, which writes the OpenAPI document, and one can fail if they do so at the same time.
// AddDotnetProject adds this build resource.
var apiBuild = builder.Resources.Single(resource => resource.Name == "__dotnet-project-build");
migrationsBundle.WaitForCompletion(builder.CreateResourceBuilder(apiBuild));

// The Angular SSR dev server from web/ (`npm start`), on the port Aspire passes in $PORT.
// Aspire serves it on http://localhost:4200, or on a random port if 4200 is taken.
// Integration tests set IncludeWebKey to false so they never start Node (ADR 0006).
if (!string.Equals(builder.Configuration[KontorfishResources.IncludeWebKey], "false", StringComparison.OrdinalIgnoreCase))
{
    const int preferredWebPort = 4200;
    var isWebPortTaken = IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners()
        .Any(listener => listener.Port == preferredWebPort);

    builder.AddJavaScriptApp(KontorfishResources.Web, Path.Combine(backendDirectory, "..", "web"), "start")
        .WithHttpEndpoint(port: isWebPortTaken ? null : preferredWebPort, env: "PORT")
        .WithEnvironment("API_BASE_URL", api.GetEndpoint("http"))
        .WaitFor(api);
}

builder.Build().Run();
