using Kontorfish.Api.Common.Database;
using Npgsql;

namespace Kontorfish.Api.IntegrationTests.Migrations;

public sealed class MigrationStepTests
{
    private static readonly TimeSpan Timeout = TimeSpan.FromMinutes(3);

    [Fact]
    public async Task Waits_for_the_advisory_lock_held_by_another_migration_run()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var app = await KontorfishApp.StartAsync(ct).WaitAsync(Timeout, ct);
        await WaitForMigrationsToFinishAsync(app, ct);

        await using var otherRun = new NpgsqlConnection(await app.GetConnectionStringAsync(KontorfishResources.Database, ct));
        await otherRun.OpenAsync(ct);
        await ExecuteAsync(otherRun, $"SELECT pg_advisory_lock({AdvisoryLocks.Migrations})", ct);

        await app.ResourceCommands.ExecuteCommandAsync(KontorfishResources.Migrations, KnownResourceCommands.StartCommand, ct);
        await WaitUntilAsync(() => CountWaitingAdvisoryLocksAsync(otherRun, ct), waiting => waiting > 0, ct);
        Assert.Equal(KnownResourceStates.Running, CurrentState(app, KontorfishResources.Migrations));

        await ExecuteAsync(otherRun, $"SELECT pg_advisory_unlock({AdvisoryLocks.Migrations})", ct);
        var finished = await WaitForMigrationsToFinishAsync(app, ct);
        Assert.Equal(0, finished.Snapshot.ExitCode);
    }

    private static async Task<ResourceEvent> WaitForMigrationsToFinishAsync(DistributedApplication app, CancellationToken ct) =>
        await app.ResourceNotifications
            .WaitForResourceAsync(KontorfishResources.Migrations, e => e.Snapshot.State?.Text == KnownResourceStates.Finished, ct)
            .WaitAsync(Timeout, ct);

    private static string? CurrentState(DistributedApplication app, string resourceName) =>
        app.ResourceNotifications.TryGetCurrentState(resourceName, out var resourceEvent)
            ? resourceEvent.Snapshot.State?.Text
            : null;

    private static async Task<long> CountWaitingAdvisoryLocksAsync(NpgsqlConnection connection, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(
            "SELECT count(*) FROM pg_locks WHERE locktype = 'advisory' AND NOT granted", connection);
        return (long)(await command.ExecuteScalarAsync(ct))!;
    }

    private static async Task ExecuteAsync(NpgsqlConnection connection, string sql, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(sql, connection);
        await command.ExecuteScalarAsync(ct);
    }

    private static async Task WaitUntilAsync<T>(Func<Task<T>> probe, Func<T, bool> condition, CancellationToken ct)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(30));
        while (!condition(await probe()))
        {
            await Task.Delay(TimeSpan.FromMilliseconds(200), timeout.Token);
        }
    }
}
