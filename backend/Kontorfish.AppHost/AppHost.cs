var builder = DistributedApplication.CreateBuilder(args);

var postgres = builder.AddPostgres("postgres");
var database = postgres.AddDatabase("kontorfish");

// The migration step is the same EF Core migration bundle the container runs (ADR 0004):
// built first, then run against the database. The API starts only once it has exited with code 0.
var backendDirectory = builder.AppHostDirectory + "/..";
var bundlePath = Path.GetFullPath(Path.Combine(
    backendDirectory, "Kontorfish.Api", "bin", "efbundle", OperatingSystem.IsWindows() ? "efbundle.exe" : "efbundle"));

var migrationsBundle = builder.AddExecutable(
        "migrations-bundle",
        "dotnet",
        backendDirectory,
        "ef", "migrations", "bundle",
        "--project", "Kontorfish.Api",
        "--startup-project", "Kontorfish.Api",
        "--output", bundlePath,
        "--force");

var migrations = builder.AddExecutable("migrations", bundlePath, backendDirectory)
    .WithReference(database)
    .WaitFor(database)
    .WaitForCompletion(migrationsBundle);

builder.AddDotnetProject("api", "../Kontorfish.Api/Kontorfish.Api.csproj")
    .WithReference(database)
    .WaitFor(database)
    .WaitForCompletion(migrations)
    .WithHttpHealthCheck("/api/health");

builder.Build().Run();
