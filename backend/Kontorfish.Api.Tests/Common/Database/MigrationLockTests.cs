using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Tests.Testing;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;

namespace Kontorfish.Api.Tests.Common.Database;

/// <summary>ADR 0004: the lock EF Core takes around a migration run is a PostgreSQL advisory lock.</summary>
public sealed class MigrationLockTests : IAsyncDisposable
{
    // "Kontor" in ASCII, as a decimal. Changing it would let an old and a new version migrate at the same time.
    private const string Lock = "SELECT pg_advisory_lock(82941966577522)";
    private const string Unlock = "SELECT pg_advisory_unlock(82941966577522)";

    private readonly FakePostgres _postgres = new();
    private readonly ApiFactory _api;
    private readonly AsyncServiceScope _scope;
    private readonly IHistoryRepository _history;

    public MigrationLockTests()
    {
        _api = new ApiFactory(_postgres);
        _scope = _api.Services.CreateAsyncScope();
        _history = _scope.ServiceProvider.GetRequiredService<KontorfishDbContext>().GetService<IHistoryRepository>();
    }

    public async ValueTask DisposeAsync()
    {
        await _scope.DisposeAsync();
        await _api.DisposeAsync();
    }

    [Fact]
    public void Is_an_advisory_lock_held_until_it_is_disposed()
    {
        var migrationLock = _history.AcquireDatabaseLock();
        Assert.Equal([Lock], _postgres.Commands);

        migrationLock.Dispose();
        Assert.Equal([Lock, Unlock], _postgres.Commands);
    }

    [Fact]
    public async Task Is_an_advisory_lock_held_until_it_is_disposed_asynchronously()
    {
        var migrationLock = await _history.AcquireDatabaseLockAsync(TestContext.Current.CancellationToken);
        Assert.Equal([Lock], _postgres.Commands);

        await migrationLock.DisposeAsync();
        Assert.Equal([Lock, Unlock], _postgres.Commands);
    }
}
