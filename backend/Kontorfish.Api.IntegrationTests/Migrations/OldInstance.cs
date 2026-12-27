using Kontorfish.Api.Common.Database;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;

namespace Kontorfish.Api.IntegrationTests.Migrations;

/// <summary>A database of its own with the schema up to one migration, deleted at the end.</summary>
internal sealed class OldInstance(KontorfishDbContext db) : IAsyncDisposable
{
    public KontorfishDbContext Db => db;

    public static async Task<OldInstance> CreateAsync(SharedApp sharedApp, string lastMigration, CancellationToken ct)
    {
        var app = await sharedApp.GetNewInstanceAsync(ct);
        var server = await app.GetConnectionStringAsync(KontorfishResources.Database, ct);
        // Not pooled, so that no connection is left open when the database is deleted.
        var connection = new NpgsqlConnectionStringBuilder(server) { Database = "old-instance", Pooling = false };
        var instance = new OldInstance(Database.Open(connection.ConnectionString));
        try
        {
            await instance.Db.GetService<IMigrator>().MigrateAsync(lastMigration, ct);
            return instance;
        }
        catch
        {
            await instance.DisposeAsync();
            throw;
        }
    }

    public async ValueTask DisposeAsync()
    {
        await db.Database.EnsureDeletedAsync(CancellationToken.None);
        await db.DisposeAsync();
    }
}
