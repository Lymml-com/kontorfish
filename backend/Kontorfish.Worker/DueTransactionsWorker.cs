using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.RecurringTransactions;

namespace Kontorfish.Worker;

/// <summary>Creates the transactions that are due, directly after starting and then every minute (ADR 0015).</summary>
public sealed partial class DueTransactionsWorker(
    IServiceScopeFactory scopes, TimeProvider time, Heartbeat heartbeat, ILogger<DueTransactionsWorker> logger)
    : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromMinutes(1);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(Interval, time);
        do
        {
            try
            {
                if (await CreateAllDueAsync(stoppingToken))
                {
                    await heartbeat.BeatAsync(stoppingToken);
                }
            }
            catch (Exception exception) when (!stoppingToken.IsCancellationRequested)
            {
                LogCheckFailed(exception);
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    /// <summary>Returns whether it works: nothing was due, or at least one recurring transaction could be processed.</summary>
    private async Task<bool> CreateAllDueAsync(CancellationToken cancellationToken)
    {
        List<Guid> ids;
        await using (var scope = scopes.CreateAsyncScope())
        {
            ids = await DatabaseOf(scope).FindDueAsync(time.GetUtcNow(), cancellationToken);
        }

        var works = ids.Count == 0;
        foreach (var id in ids)
        {
            // Each has its own DbContext, so that nothing of one that failed is saved with the next.
            await using var scope = scopes.CreateAsyncScope();
            try
            {
                await DatabaseOf(scope).CreateDueAsync(id, time, cancellationToken);
                works = true;
            }
            catch (Exception exception) when (!cancellationToken.IsCancellationRequested)
            {
                LogCreatingFailed(exception, id);
            }
        }

        return works;
    }

    private static KontorfishDbContext DatabaseOf(AsyncServiceScope scope) =>
        scope.ServiceProvider.GetRequiredService<KontorfishDbContext>();

    [LoggerMessage(LogLevel.Error, "Checking for due transactions failed. The next attempt is in a minute.")]
    private partial void LogCheckFailed(Exception exception);

    [LoggerMessage(LogLevel.Error, "Creating the due transactions of recurring transaction {Id} failed. The next attempt is in a minute.")]
    private partial void LogCreatingFailed(Exception exception, Guid id);
}
