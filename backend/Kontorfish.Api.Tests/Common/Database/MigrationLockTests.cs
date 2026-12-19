using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Tests.Testing;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;

namespace Kontorfish.Api.Tests.Common.Database;

/// <summary>ADR 0004: the lock EF Core takes around a migration run is a PostgreSQL advisory lock.</summary>
public sealed class MigrationLockTests
{
    // "Kontor" in ASCII, as a decimal. Changing it would let an old and a new version migrate at the same time.
    private const string Lock = "SELECT pg_advisory_lock(82941966577522)";
    private const string Unlock = "SELECT pg_advisory_unlock(82941966577522)";

    [Fact]
    public async Task Is_an_advisory_lock_held_until_it_is_disposed()
    {
        var postgres = new FakePostgres();
        await using var api = new ApiFactory(postgres);
        await using var scope = api.Services.CreateAsyncScope();
        var history = scope.ServiceProvider.GetRequiredService<KontorfishDbContext>().GetService<IHistoryRepository>();

        var migrationLock = history.AcquireDatabaseLock();
        Assert.Equal([Lock], postgres.Commands);

        migrationLock.Dispose();
        Assert.Equal([Lock, Unlock], postgres.Commands);
    }

    [Fact]
    public async Task Is_an_advisory_lock_held_until_it_is_disposed_asynchronously()
    {
        var postgres = new FakePostgres();
        await using var api = new ApiFactory(postgres);
        await using var scope = api.Services.CreateAsyncScope();
        var history = scope.ServiceProvider.GetRequiredService<KontorfishDbContext>().GetService<IHistoryRepository>();

        var migrationLock = await history.AcquireDatabaseLockAsync(TestContext.Current.CancellationToken);
        Assert.Equal([Lock], postgres.Commands);

        await migrationLock.DisposeAsync();
        Assert.Equal([Lock, Unlock], postgres.Commands);
    }
}
