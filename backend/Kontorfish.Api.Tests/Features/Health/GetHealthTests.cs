using System.Net;
using System.Text.Json;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Tests.Testing;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Tests.Features.Health;

public sealed class GetHealthTests
{
    [Fact]
    public async Task Reports_healthy_when_every_migration_is_applied()
    {
        var (status, report) = await GetHealthAsync(new FakePostgres(AllMigrations()));

        Assert.Equal(HttpStatusCode.OK, status);
        AssertReport(report, "healthy", databaseReachable: true, migrationsApplied: true);
    }

    [Fact]
    public async Task Reports_unhealthy_with_503_when_a_migration_is_pending()
    {
        var (status, report) = await GetHealthAsync(new FakePostgres());

        Assert.Equal(HttpStatusCode.ServiceUnavailable, status);
        AssertReport(report, "unhealthy", databaseReachable: true, migrationsApplied: false);
    }

    [Fact]
    public async Task Reports_unhealthy_with_503_when_the_database_is_unreachable()
    {
        var (status, report) = await GetHealthAsync(postgres: null);

        Assert.Equal(HttpStatusCode.ServiceUnavailable, status);
        AssertReport(report, "unhealthy", databaseReachable: false, migrationsApplied: false);
    }

    private static string[] AllMigrations()
    {
        var options = new DbContextOptionsBuilder<KontorfishDbContext>().UseNpgsql().Options;
        using var db = new KontorfishDbContext(options);
        return [.. db.Database.GetMigrations()];
    }

    private static async Task<(HttpStatusCode Status, JsonElement Report)> GetHealthAsync(FakePostgres? postgres)
    {
        var ct = TestContext.Current.CancellationToken;
        await using var api = new ApiFactory(postgres);
        using var http = api.CreateClient();
        using var response = await http.GetAsync(new Uri("/api/health", UriKind.Relative), ct);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync(ct));
        return (response.StatusCode, body.RootElement.Clone());
    }

    private static void AssertReport(JsonElement report, string status, bool databaseReachable, bool migrationsApplied)
    {
        Assert.Equal(status, report.GetProperty("status").GetString());
        Assert.Equal(databaseReachable, report.GetProperty("databaseReachable").GetBoolean());
        Assert.Equal(migrationsApplied, report.GetProperty("migrationsApplied").GetBoolean());
        Assert.Matches(@"^\d+\.\d+\.\d+", report.GetProperty("version").GetString());
    }
}
