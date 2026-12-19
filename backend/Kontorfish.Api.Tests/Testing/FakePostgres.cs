using System.Data;
using System.Data.Common;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace Kontorfish.Api.Tests.Testing;

/// <summary>
/// Answers EF Core's connections and commands in place of a PostgreSQL server, and records the SQL it was sent.
/// It knows only the migration history; whether the SQL works is checked by the integration tests.
/// </summary>
internal sealed class FakePostgres(params string[] appliedMigrations)
    : DbCommandInterceptor, IDbConnectionInterceptor
{
    /// <summary>Nothing listens on port 1, so connecting without the fake is refused at once.</summary>
    public const string UnreachableConnectionString = "Host=127.0.0.1;Port=1;Database=kontorfish;Username=test;Timeout=5";

    private readonly List<string> _commands = [];

    public IReadOnlyList<string> Commands => _commands;

    public InterceptionResult ConnectionOpening(DbConnection connection, ConnectionEventData eventData, InterceptionResult result) =>
        InterceptionResult.Suppress();

    public ValueTask<InterceptionResult> ConnectionOpeningAsync(
        DbConnection connection, ConnectionEventData eventData, InterceptionResult result, CancellationToken cancellationToken = default) =>
        ValueTask.FromResult(InterceptionResult.Suppress());

    public override InterceptionResult<object> ScalarExecuting(
        DbCommand command, CommandEventData eventData, InterceptionResult<object> result)
    {
        _commands.Add(command.CommandText);
        return InterceptionResult<object>.SuppressWithResult(true);
    }

    public override ValueTask<InterceptionResult<object>> ScalarExecutingAsync(
        DbCommand command, CommandEventData eventData, InterceptionResult<object> result, CancellationToken cancellationToken = default) =>
        ValueTask.FromResult(ScalarExecuting(command, eventData, result));

    public override InterceptionResult<int> NonQueryExecuting(
        DbCommand command, CommandEventData eventData, InterceptionResult<int> result)
    {
        _commands.Add(command.CommandText);
        return InterceptionResult<int>.SuppressWithResult(0);
    }

    public override ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(
        DbCommand command, CommandEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default) =>
        ValueTask.FromResult(NonQueryExecuting(command, eventData, result));

    public override InterceptionResult<DbDataReader> ReaderExecuting(
        DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result)
    {
        _commands.Add(command.CommandText);
        return InterceptionResult<DbDataReader>.SuppressWithResult(HistoryRows().CreateDataReader());
    }

    public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(
        DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default) =>
        ValueTask.FromResult(ReaderExecuting(command, eventData, result));

    private DataTable HistoryRows()
    {
        var table = new DataTable();
        table.Columns.Add("MigrationId", typeof(string));
        table.Columns.Add("ProductVersion", typeof(string));
        foreach (var migration in appliedMigrations)
        {
            table.Rows.Add(migration, "11.0.1");
        }

        return table;
    }
}
