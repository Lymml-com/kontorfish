using Kontorfish.Api.Common.Database;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.IntegrationTests;

/// <summary>The app's database, for what no endpoint shows or does.</summary>
internal static class Database
{
    public static async Task<KontorfishDbContext> OpenAsync(DistributedApplication app, CancellationToken ct) =>
        Open(await app.GetConnectionStringAsync(KontorfishResources.Database, ct));

    public static KontorfishDbContext Open(string? connectionString) =>
        new(new DbContextOptionsBuilder<KontorfishDbContext>().UseNpgsql(connectionString).Options);
}
