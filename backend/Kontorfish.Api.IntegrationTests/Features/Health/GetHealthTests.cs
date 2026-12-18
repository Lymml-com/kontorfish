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
            .WaitForResourceAsync(KontorfishApp.Migrations, e => KnownResourceStates.TerminalStates.Contains(e.Snapshot.State?.Text), ct)
            .WaitAsync(StartupTimeout, ct);
        Assert.Equal(KnownResourceStates.Finished, migrations.Snapshot.State?.Text);
        Assert.Equal(0, migrations.Snapshot.ExitCode);

        await app.ResourceNotifications.WaitForResourceHealthyAsync(KontorfishApp.Api, ct).WaitAsync(StartupTimeout, ct);
        using var http = app.CreateHttpClient(KontorfishApp.Api, "http");
        using var response = await http.GetAsync(new Uri("/api/health", UriKind.Relative), ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync(ct));
        var root = body.RootElement;
        Assert.Equal("healthy", root.GetProperty("status").GetString());
        Assert.True(root.GetProperty("databaseReachable").GetBoolean());
        Assert.True(root.GetProperty("migrationsApplied").GetBoolean());
        Assert.False(string.IsNullOrWhiteSpace(root.GetProperty("version").GetString()));
    }

    [Fact]
    public async Task Reports_unhealthy_with_503_when_the_database_is_unreachable()
    {
        var ct = TestContext.Current.CancellationToken;
        await using var app = await KontorfishApp.StartAsync(ct).WaitAsync(StartupTimeout, ct);
        await app.ResourceNotifications.WaitForResourceHealthyAsync(KontorfishApp.Api, ct).WaitAsync(StartupTimeout, ct);

        await app.ResourceCommands.ExecuteCommandAsync(KontorfishApp.Postgres, KnownResourceCommands.StopCommand, ct);
        await app.ResourceNotifications
            .WaitForResourceAsync(KontorfishApp.Postgres, e => KnownResourceStates.TerminalStates.Contains(e.Snapshot.State?.Text), ct)
            .WaitAsync(StartupTimeout, ct);

        using var http = app.CreateHttpClient(KontorfishApp.Api, "http");
        using var response = await http.GetAsync(new Uri("/api/health", UriKind.Relative), ct);

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync(ct));
        var root = body.RootElement;
        Assert.Equal("unhealthy", root.GetProperty("status").GetString());
        Assert.False(root.GetProperty("databaseReachable").GetBoolean());
        Assert.False(root.GetProperty("migrationsApplied").GetBoolean());
        Assert.False(string.IsNullOrWhiteSpace(root.GetProperty("version").GetString()));
    }
}
