using System.Text.Json;

namespace Kontorfish.Api.IntegrationTests.Features.Health;

public sealed class GetHealthTests
{
    private static readonly TimeSpan StartupTimeout = TimeSpan.FromMinutes(3);

    [Fact]
    public async Task Reports_healthy_after_the_migration_step_has_run()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var app = await KontorfishApp.StartAsync(ct).WaitAsync(StartupTimeout, ct);

        var migrations = await app.ResourceNotifications
            .WaitForResourceAsync(KontorfishResources.Migrations, e => KnownResourceStates.TerminalStates.Contains(e.Snapshot.State?.Text), ct)
            .WaitAsync(StartupTimeout, ct);
        Assert.Equal(KnownResourceStates.Finished, migrations.Snapshot.State?.Text);
        Assert.Equal(0, migrations.Snapshot.ExitCode);

        await app.ResourceNotifications.WaitForResourceHealthyAsync(KontorfishResources.Api, ct).WaitAsync(StartupTimeout, ct);
        var (status, report) = await GetHealthAsync(app, ct);

        Assert.Equal(HttpStatusCode.OK, status);
        AssertReport(report, "healthy", databaseReachable: true, migrationsApplied: true);
    }

    [Fact]
    public async Task Reports_unhealthy_with_503_when_the_database_is_unreachable()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var app = await KontorfishApp.StartAsync(ct).WaitAsync(StartupTimeout, ct);
        await app.ResourceNotifications.WaitForResourceHealthyAsync(KontorfishResources.Api, ct).WaitAsync(StartupTimeout, ct);

        await app.ResourceCommands.ExecuteCommandAsync(KontorfishResources.Postgres, KnownResourceCommands.StopCommand, ct);
        await app.ResourceNotifications
            .WaitForResourceAsync(KontorfishResources.Postgres, e => KnownResourceStates.TerminalStates.Contains(e.Snapshot.State?.Text), ct)
            .WaitAsync(StartupTimeout, ct);

        var (status, report) = await GetHealthAsync(app, ct);

        Assert.Equal(HttpStatusCode.ServiceUnavailable, status);
        AssertReport(report, "unhealthy", databaseReachable: false, migrationsApplied: false);
    }

    private static async Task<(HttpStatusCode Status, JsonElement Report)> GetHealthAsync(DistributedApplication app, CancellationToken ct)
    {
        using var http = app.CreateHttpClient(KontorfishResources.Api, "http");
        using var response = await http.GetAsync(new Uri("/api/health", UriKind.Relative), ct);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync(ct));
        return (response.StatusCode, body.RootElement.Clone());
    }

    private static void AssertReport(JsonElement report, string status, bool databaseReachable, bool migrationsApplied)
    {
        Assert.Equal(status, report.GetProperty("status").GetString());
        Assert.Equal(databaseReachable, report.GetProperty("databaseReachable").GetBoolean());
        Assert.Equal(migrationsApplied, report.GetProperty("migrationsApplied").GetBoolean());
        Assert.False(string.IsNullOrWhiteSpace(report.GetProperty("version").GetString()));
    }
}
