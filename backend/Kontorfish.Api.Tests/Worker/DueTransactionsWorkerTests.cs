using System.Threading.Channels;
using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.Tests.Testing;
using Kontorfish.Worker;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Time.Testing;

namespace Kontorfish.Api.Tests.Worker;

/// <summary>
/// How the worker deals with failures. That it creates transactions is checked by the integration tests, because locking
/// needs PostgreSQL: on the in-memory database, every recurring transaction fails. It has no database transactions either,
/// so no transaction can be created at all unless a test makes it ignore that.
/// </summary>
public sealed class DueTransactionsWorkerTests : IDisposable
{
    private const string NothingCanBeCreated = "No transaction can be created at all.";

    private static readonly DateTimeOffset Now = new(2027, 1, 31, 11, 0, 0, TimeSpan.Zero);

    private readonly DirectoryInfo _files = Directory.CreateTempSubdirectory();
    private readonly FakeTimeProvider _time = new(Now);
    private readonly LoggedErrors _errors = new();

    private string HeartbeatFile => Path.Combine(_files.FullName, "heartbeat");

    public void Dispose() => _files.Delete(recursive: true);

    [Fact]
    public async Task Checks_again_after_a_minute_if_the_database_was_unreachable()
    {
        var ct = TestContext.Current.CancellationToken;
        var isReachable = false;
        using var worker = CreateWorker(() => isReachable ? InMemoryDatabase.Create() : Unreachable());

        await worker.StartAsync(ct);
        Assert.StartsWith("Checking for due transactions failed.", await _errors.NextAsync(ct), StringComparison.Ordinal);
        Assert.False(File.Exists(HeartbeatFile));

        isReachable = true;
        _time.Advance(TimeSpan.FromMinutes(1));
        await WaitForHeartbeatAsync(ct);

        await worker.StopAsync(ct);
    }

    [Fact]
    public async Task One_that_fails_does_not_stop_the_others_but_there_is_no_heartbeat_while_no_transaction_can_be_created()
    {
        var ct = TestContext.Current.CancellationToken;
        var database = InMemory().Options;
        await using var db = new KontorfishDbContext(database);
        var account = AddAccount(db);
        // Not due yet: the day begins there an hour later. It would fail too.
        db.RecurringTransactions.Add(Recurring(account, new DateOnly(2027, 2, 1), "Pacific/Kwajalein"));
        RecurringTransaction[] due = [Recurring(account, new DateOnly(2027, 1, 30)), Recurring(account, new DateOnly(2027, 1, 31))];
        db.RecurringTransactions.AddRange(due);
        await db.SaveChangesAsync(ct);
        using var worker = CreateWorker(() => new KontorfishDbContext(database));

        await worker.StartAsync(ct);

        Assert.Contains($"{due[0].Id}", await _errors.NextAsync(ct), StringComparison.Ordinal);
        Assert.Contains($"{due[1].Id}", await _errors.NextAsync(ct), StringComparison.Ordinal);
        Assert.StartsWith(NothingCanBeCreated, await _errors.NextAsync(ct), StringComparison.Ordinal);
        db.RecurringTransactions.Remove(due[0]);
        await db.SaveChangesAsync(ct);
        _time.Advance(TimeSpan.FromMinutes(1));
        // By now, the check before it is over.
        Assert.Contains($"{due[1].Id}", await _errors.NextAsync(ct), StringComparison.Ordinal);
        Assert.StartsWith(NothingCanBeCreated, await _errors.NextAsync(ct), StringComparison.Ordinal);
        Assert.False(File.Exists(HeartbeatFile));

        db.RecurringTransactions.Remove(due[1]);
        await db.SaveChangesAsync(ct);
        _time.Advance(TimeSpan.FromMinutes(1));
        await WaitForHeartbeatAsync(ct);

        await worker.StopAsync(ct);
    }

    [Fact]
    public async Task There_is_a_heartbeat_if_everything_due_fails_but_transactions_can_be_created()
    {
        var ct = TestContext.Current.CancellationToken;
        var database = InMemory().ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning)).Options;
        await using var db = new KontorfishDbContext(database);
        var due = Recurring(AddAccount(db), new DateOnly(2027, 1, 31));
        db.RecurringTransactions.Add(due);
        await db.SaveChangesAsync(ct);
        using var worker = CreateWorker(() => new KontorfishDbContext(database));

        await worker.StartAsync(ct);

        await WaitForHeartbeatAsync(ct);
        Assert.Contains($"{due.Id}", await _errors.NextAsync(ct), StringComparison.Ordinal);
        // It stays noticeable in the log.
        _time.Advance(TimeSpan.FromMinutes(1));
        Assert.Contains($"{due.Id}", await _errors.NextAsync(ct), StringComparison.Ordinal);

        await worker.StopAsync(ct);
    }

    private static DbContextOptionsBuilder<KontorfishDbContext> InMemory() =>
        new DbContextOptionsBuilder<KontorfishDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString());

    private static KontorfishDbContext Unreachable() =>
        new(new DbContextOptionsBuilder<KontorfishDbContext>().UseNpgsql(FakePostgres.UnreachableConnectionString).Options);

    private static Guid AddAccount(KontorfishDbContext db) =>
        db.Accounts.Add(new Account
        {
            WorkspaceId = Guid.NewGuid(),
            Name = "Everyday",
            Type = AccountType.Checking,
            Currency = "EUR",
        }).Entity.Id;

    private static RecurringTransaction Recurring(Guid account, DateOnly next, string timeZone = "UTC") => new()
    {
        AccountId = account,
        Amount = -1,
        Currency = "EUR",
        Title = "Rent",
        IntervalCount = 1,
        IntervalUnit = IntervalUnit.Months,
        NextDate = next,
        OriginalDay = next.Day,
        TimeZone = timeZone,
    };

    private DueTransactionsWorker CreateWorker(Func<KontorfishDbContext> openDatabase)
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection([new(Heartbeat.FileKey, HeartbeatFile)])
            .Build();
        var scopes = new ServiceCollection()
            .AddScoped(_ => openDatabase())
            .BuildServiceProvider()
            .GetRequiredService<IServiceScopeFactory>();
        return new DueTransactionsWorker(scopes, _time, new Heartbeat(configuration), _errors);
    }

    private async Task WaitForHeartbeatAsync(CancellationToken ct)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(30));
        while (!File.Exists(HeartbeatFile))
        {
            await Task.Delay(TimeSpan.FromMilliseconds(20), timeout.Token);
        }
    }

    private sealed class LoggedErrors : ILogger<DueTransactionsWorker>
    {
        private readonly Channel<string> _messages = Channel.CreateUnbounded<string>();

        public async Task<string> NextAsync(CancellationToken ct) =>
            await _messages.Reader.ReadAsync(ct).AsTask().WaitAsync(TimeSpan.FromSeconds(30), ct);

        public IDisposable? BeginScope<TState>(TState state)
            where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(
            LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
        {
            if (logLevel >= LogLevel.Error)
            {
                _messages.Writer.TryWrite(formatter(state, exception));
            }
        }
    }
}
