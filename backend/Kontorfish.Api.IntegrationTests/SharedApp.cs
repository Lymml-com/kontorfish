using Npgsql;

namespace Kontorfish.Api.IntegrationTests;

/// <summary>
/// One running app for every test that doesn't need its own, because starting one takes far longer than a test.
/// A test needs its own if it stops a resource or depends on how the app starts.
/// </summary>
public sealed class SharedApp : IAsyncDisposable
{
    // Emptying the keys would break the running APIs, which keep them in memory.
    private const string EmptyTables = """
        DO $$ BEGIN EXECUTE (
            SELECT 'TRUNCATE ' || string_agg(format('%I.%I', schemaname, tablename), ', ') || ' RESTART IDENTITY CASCADE'
            FROM pg_tables
            WHERE schemaname = 'public' AND tablename NOT IN ('__EFMigrationsHistory', 'DataProtectionKeys'));
        END $$
        """;

    private readonly DirectoryInfo _files = Directory.CreateTempSubdirectory();
    private readonly OtherApi _otherApi = new();
    private DistributedApplication? _app;
    private Task<DistributedApplication>? _start;

    /// <summary>What the worker writes after every check that worked, as in the image.</summary>
    public string WorkerHeartbeatFile => Path.Combine(_files.FullName, "worker-heartbeat");

    /// <summary>The app as a new instance: no User exists yet. Starts it on first use.</summary>
    /// <remarks><see cref="OtherApi"/> runs too, but a test that uses it has to wait until it is healthy.</remarks>
    public async Task<DistributedApplication> GetNewInstanceAsync(CancellationToken ct)
    {
        // Keeps a failed start too, so the remaining tests fail at once instead of each waiting for the timeout.
        _start ??= StartAsync(ct);
        var app = await _start;

        await using var connection = new NpgsqlConnection(await app.GetConnectionStringAsync(KontorfishResources.Database, ct));
        await connection.OpenAsync(ct);
        await using var command = new NpgsqlCommand(EmptyTables, connection);
        await command.ExecuteNonQueryAsync(ct);
        return app;
    }

    public async ValueTask DisposeAsync()
    {
        if (_app is not null)
        {
            await _app.DisposeAsync();
        }

        _otherApi.Dispose();
        _files.Delete(recursive: true);
    }

    private async Task<DistributedApplication> StartAsync(CancellationToken ct)
    {
        _app = await KontorfishApp.StartAsync(
            builder =>
            {
                _otherApi.AddTo(builder);
                OtherWorker.AddTo(builder);
                var worker = builder.Resources.OfType<IResourceWithEnvironment>().Single(r => r.Name == KontorfishResources.Worker);
                builder.CreateResourceBuilder(worker).WithEnvironment("Kontorfish__WorkerHeartbeatFile", WorkerHeartbeatFile);
            },
            ct);
        await KontorfishApp.WaitForHealthyAsync(_app, KontorfishResources.Api, ct);
        return _app;
    }
}
