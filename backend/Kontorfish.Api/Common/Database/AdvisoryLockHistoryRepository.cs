// NpgsqlHistoryRepository is internal API (EF1001). It is the only hook to change how migrations lock.
#pragma warning disable EF1001
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql.EntityFrameworkCore.PostgreSQL.Migrations.Internal;

namespace Kontorfish.Api.Common.Database;

/// <summary>
/// Holds a session-level PostgreSQL advisory lock for the whole migration run (ADR 0004), so two
/// migration steps started at the same time run one after the other. Npgsql's default is a table lock per transaction.
/// </summary>
public sealed class AdvisoryLockHistoryRepository(HistoryRepositoryDependencies dependencies)
    : NpgsqlHistoryRepository(dependencies)
{
    /// <summary>Lock key shared by every Kontorfish migration run ("Kontor" in ASCII).</summary>
    public const long LockKey = 0x4B6F6E746F72;

    public override LockReleaseBehavior LockReleaseBehavior => LockReleaseBehavior.Connection;

    public override IMigrationsDatabaseLock AcquireDatabaseLock()
    {
        Command($"SELECT pg_advisory_lock({LockKey})").ExecuteScalar(Parameters());
        return new AdvisoryLock(this, Command($"SELECT pg_advisory_unlock({LockKey})"), Parameters());
    }

    public override async Task<IMigrationsDatabaseLock> AcquireDatabaseLockAsync(CancellationToken cancellationToken = default)
    {
        await Command($"SELECT pg_advisory_lock({LockKey})").ExecuteScalarAsync(Parameters(), cancellationToken);
        return new AdvisoryLock(this, Command($"SELECT pg_advisory_unlock({LockKey})"), Parameters());
    }

    private IRelationalCommand Command(string sql) => Dependencies.RawSqlCommandBuilder.Build(sql);

    private RelationalCommandParameterObject Parameters() => new(
        Dependencies.Connection,
        null,
        null,
        Dependencies.CurrentContext.Context,
        Dependencies.CommandLogger,
        CommandSource.Migrations);

    private sealed class AdvisoryLock(
        IHistoryRepository historyRepository,
        IRelationalCommand release,
        RelationalCommandParameterObject parameters) : IMigrationsDatabaseLock
    {
        public IHistoryRepository HistoryRepository => historyRepository;

        public void Dispose() => release.ExecuteScalar(parameters);

        public async ValueTask DisposeAsync() => await release.ExecuteScalarAsync(parameters);
    }
}
