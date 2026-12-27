using System.Text.Json;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Transactions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Kontorfish.Api.IntegrationTests.Features.RecurringTransactions;

/// <summary>What the worker does by itself. Tests can only make something due in the database.</summary>
public sealed class WorkerTests(SharedApp sharedApp)
{
    private static readonly TimeSpan Timeout = TimeSpan.FromMinutes(1);

    [Fact]
    public async Task Creates_every_missed_date_once_and_goes_on_after_one_that_fails()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var today = TransactionsApi.Today;
            var broken = await SetUpWeeklyAsync(browser, account, "Broken", ct);
            var missed = await SetUpWeeklyAsync(browser, account, "Missed", ct);
            var ending = await SetUpWeeklyAsync(browser, account, "Ending", ct);
            var later = await SetUpWeeklyAsync(browser, account, "Later", ct);
            await using var db = await Database.OpenAsync(app, ct);
            await db.RecurringTransactions.Where(r => r.Id == ending)
                .ExecuteUpdateAsync(set => set.SetProperty(r => r.EndDate, today.AddDays(-8)), ct);
            await db.RecurringTransactions.Where(r => r.Id == broken)
                .ExecuteUpdateAsync(set => set.SetProperty(r => r.TimeZone, "Not/AZone"), ct);

            // The broken one is due the longest, so the worker comes to it first.
            await MakeDueAsync(db, broken, today.AddDays(-28), ct);
            await MakeDueAsync(db, ending, today.AddDays(-21), ct);
            await MakeDueAsync(db, missed, today.AddDays(-14), ct);
            await CheckNowAsync(app, ct);

            var created = await WaitForTransactionsAsync(browser, account, 5, ct);
            Assert.Equal(
                [
                    $"Missed {today:yyyy-MM-dd}",
                    $"Missed {today.AddDays(-7):yyyy-MM-dd}",
                    $"Ending {today.AddDays(-14):yyyy-MM-dd}",
                    $"Missed {today.AddDays(-14):yyyy-MM-dd}",
                    $"Ending {today.AddDays(-21):yyyy-MM-dd}",
                ],
                created.Select(Describe).OrderByDescending(shown => shown[^10..]).ThenBy(shown => shown));
            var listed = (await RecurringTransactionsApi.ListAsync(browser, ct)).ToDictionary(r => r.GetProperty("id").GetGuid());
            Assert.Equal($"{today.AddDays(7):yyyy-MM-dd}", listed[missed].GetProperty("nextDate").GetString());
            Assert.True(listed[ending].GetProperty("isEnded").GetBoolean());

            var unwanted = created.Single(t => Describe(t) == $"Missed {today:yyyy-MM-dd}").GetProperty("id").GetGuid();
            using var deleted = await TransactionsApi.DeleteAsync(browser, unwanted, ct);
            Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
            // Once this one is created, the worker has checked again.
            await StopWithoutHeartbeatAsync(app, ct);
            await MakeDueAsync(db, later, today, ct);
            await RunAsync(app, KontorfishResources.Worker, KnownResourceCommands.StartCommand, ct);

            var afterwards = await WaitForTransactionsAsync(browser, account, 5, ct);
            Assert.Contains($"Later {today:yyyy-MM-dd}", afterwards.Select(Describe));
            Assert.DoesNotContain($"Missed {today:yyyy-MM-dd}", afterwards.Select(Describe));
            // From this check, in which the broken one failed again.
            await WaitForHeartbeatAsync(ct);
        }
    }

    [Fact]
    public async Task There_is_a_heartbeat_and_no_transaction_if_the_only_one_due_is_broken()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var broken = await SetUpWeeklyAsync(browser, account, "Broken", ct);
            await using var db = await Database.OpenAsync(app, ct);
            var before = await db.Transactions.Select(t => t.Id).ToListAsync(ct);
            await StopWithoutHeartbeatAsync(app, ct);
            await db.RecurringTransactions.Where(r => r.Id == broken)
                .ExecuteUpdateAsync(set => set.SetProperty(r => r.TimeZone, "Not/AZone"), ct);
            await MakeDueAsync(db, broken, TransactionsApi.Today, ct);

            await RunAsync(app, KontorfishResources.Worker, KnownResourceCommands.StartCommand, ct);

            await WaitForHeartbeatAsync(ct);
            Assert.Equal(before, await db.Transactions.Select(t => t.Id).ToListAsync(ct));
        }
    }

    [Fact]
    public async Task There_is_no_heartbeat_while_the_database_is_read_only()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var rent = await SetUpWeeklyAsync(browser, account, "Rent", ct);
            await using var db = await Database.OpenAsync(app, ct);
            await StopWithoutHeartbeatAsync(app, ct);
            await MakeDueAsync(db, rent, TransactionsApi.Today, ct);
            try
            {
                await SetReadOnlyAsync(db, true, ct);
                await RunAsync(app, KontorfishResources.Worker, KnownResourceCommands.StartCommand, ct);

                await WaitForWorkerLogAsync(app, "No transaction can be created at all.", ct);
                Assert.False(File.Exists(sharedApp.WorkerHeartbeatFile));
            }
            finally
            {
                // Even if the test was cancelled, because the other tests use the same database.
                await SetReadOnlyAsync(db, false, CancellationToken.None);
            }

            await CheckNowAsync(app, ct);
            await WaitForHeartbeatAsync(ct);
            Assert.Single(await WaitForTransactionsAsync(browser, account, 1, ct));
        }
    }

    [Fact]
    public async Task What_the_worker_creates_follows_an_edit_and_an_edit_of_an_outdated_form_repeats_nothing()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var other = await TransactionsApi.CreateAccountAsync(browser, ct);
            var today = TransactionsApi.Today;
            var id = await SetUpWeeklyAsync(browser, account, "Rent", ct);
            await EditAsync(browser, id, other, -2_000, "Flat", today.AddDays(7), ct);
            await using var db = await Database.OpenAsync(app, ct);
            await MakeDueAsync(db, id, today.AddDays(-7), ct);
            await CheckNowAsync(app, ct);

            var created = await WaitForTransactionsAsync(browser, other, 2, ct);
            Assert.Equal([$"Flat {today:yyyy-MM-dd}", $"Flat {today.AddDays(-7):yyyy-MM-dd}"], created.Select(Describe));
            Assert.All(created, transaction => Assert.Equal(-2_000, transaction.GetProperty("amount").GetInt64()));

            // The User opened the form before the worker created them.
            await EditAsync(browser, id, other, -3_000, "Flat", today.AddDays(-7), ct);

            var changed = await WaitForTransactionsAsync(browser, other, 2, ct);
            Assert.Equal(created.Select(Describe), changed.Select(Describe));
            Assert.All(changed, transaction => Assert.Equal(-3_000, transaction.GetProperty("amount").GetInt64()));
            var edited = await RecurringTransactionsApi.ReadAsync(browser, id, ct);
            Assert.Equal($"{today.AddDays(7):yyyy-MM-dd}", edited.GetProperty("nextDate").GetString());
            Assert.Empty((await TransactionsApi.ReadAsync(browser, account, ct)).Transactions);
        }
    }

    [Fact]
    public async Task What_the_worker_created_stays_after_the_deletion_and_the_worker_goes_on()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var today = TransactionsApi.Today;
            var deletedRule = await SetUpWeeklyAsync(browser, account, "Deleted", ct);
            var kept = await SetUpWeeklyAsync(browser, account, "Kept", ct);
            await using var db = await Database.OpenAsync(app, ct);
            await MakeDueAsync(db, deletedRule, today, ct);
            await CheckNowAsync(app, ct);
            var created = Assert.Single(await WaitForTransactionsAsync(browser, account, 1, ct));
            Assert.Equal(deletedRule, created.GetProperty("recurringTransactionId").GetGuid());

            using var deleted = await RecurringTransactionsApi.DeleteAsync(browser, deletedRule, ct);
            Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
            // Once this one is created, the worker has checked again.
            await MakeDueAsync(db, kept, today, ct);
            await CheckNowAsync(app, ct);

            var afterwards = (await WaitForTransactionsAsync(browser, account, 2, ct)).ToDictionary(Describe);
            Assert.Equal([$"Deleted {today:yyyy-MM-dd}", $"Kept {today:yyyy-MM-dd}"], afterwards.Keys.Order());
            Assert.Equal(
                JsonValueKind.Null, afterwards[$"Deleted {today:yyyy-MM-dd}"].GetProperty("recurringTransactionId").ValueKind);
        }
    }

    [Fact]
    public async Task Two_workers_that_start_after_a_downtime_create_each_date_once()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            // Their transactions have to fit into the first part of the Account's list.
            const int rules = 20;
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var today = TransactionsApi.Today;
            await using var db = await Database.OpenAsync(app, ct);
            await RunAsync(app, KontorfishResources.Worker, KnownResourceCommands.StopCommand, ct);
            for (var i = 0; i < rules; i++)
            {
                await MakeDueAsync(db, await SetUpWeeklyAsync(browser, account, $"Rule {i}", ct), today.AddDays(-7), ct);
            }

            await Task.WhenAll(
                RunAsync(app, KontorfishResources.Worker, KnownResourceCommands.StartCommand, ct),
                RunAsync(app, OtherWorker.Name, KnownResourceCommands.StartCommand, ct));

            await WaitForTransactionsAsync(browser, account, 2 * rules, ct);
            await RunAsync(app, OtherWorker.Name, KnownResourceCommands.StopCommand, ct);
            var perRuleAndDate = await db.Transactions.Where(t => t.RecurringTransactionId != null)
                .GroupBy(t => new { t.RecurringTransactionId, t.Date }).Select(group => group.Count()).ToListAsync(ct);
            Assert.Equal(Enumerable.Repeat(1, 2 * rules), perRuleAndDate);
        }
    }

    private static Task<Guid> SetUpWeeklyAsync(HttpClient browser, Guid account, string title, CancellationToken ct) =>
        RecurringTransactionsApi.SetUpAsync(
            browser,
            account,
            new
            {
                amount = -1_000,
                title,
                intervalCount = 1,
                intervalUnit = "weeks",
                firstDate = TransactionsApi.Today.AddDays(7),
                timeZone = "Etc/UTC",
            },
            ct);

    /// <summary>Changes the amount of all transactions and keeps the interval and the next date that was shown.</summary>
    private static async Task EditAsync(
        HttpClient browser, Guid id, Guid accountId, long amount, string title, DateOnly shownNextDate, CancellationToken ct)
    {
        using var response = await RecurringTransactionsApi.PutAsync(
            browser,
            id,
            new
            {
                accountId,
                amount,
                title,
                intervalCount = 1,
                intervalUnit = "weeks",
                nextDate = shownNextDate,
                shownNextDate,
                applyTo = "all",
            },
            ct);
        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
    }

    private static Task<int> MakeDueAsync(DbContext db, Guid id, DateOnly nextDate, CancellationToken ct) =>
        db.Set<RecurringTransaction>().Where(r => r.Id == id)
            .ExecuteUpdateAsync(set => set.SetProperty(r => r.NextDate, nextDate), ct);

    /// <summary>The Account's transactions, once there are at least this many without its starting balance.</summary>
    private static async Task<List<JsonElement>> WaitForTransactionsAsync(
        HttpClient browser, Guid account, int count, CancellationToken ct)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(Timeout);
        while (true)
        {
            var (_, transactions) = await TransactionsApi.ReadAsync(browser, account, timeout.Token);
            transactions.RemoveAll(t => t.GetProperty("type").GetString() != "ordinary");
            if (transactions.Count >= count)
            {
                return transactions;
            }

            await Task.Delay(TimeSpan.FromSeconds(1), timeout.Token);
        }
    }

    /// <summary>Stops the worker, so that the next heartbeat can only come from a check after it is started again.</summary>
    private async Task StopWithoutHeartbeatAsync(DistributedApplication app, CancellationToken ct)
    {
        await RunAsync(app, KontorfishResources.Worker, KnownResourceCommands.StopCommand, ct);
        File.Delete(sharedApp.WorkerHeartbeatFile);
    }

    /// <summary>
    /// Changes the server's configuration instead of the database's, because that also applies to connections that are
    /// already open: none in a pool stays read-only afterwards.
    /// </summary>
    private static async Task SetReadOnlyAsync(DbContext db, bool isReadOnly, CancellationToken ct)
    {
        await db.Database.ExecuteSqlRawAsync(
            isReadOnly
                ? "ALTER SYSTEM SET default_transaction_read_only = on"
                : "ALTER SYSTEM RESET default_transaction_read_only",
            ct);
        await db.Database.ExecuteSqlRawAsync("SELECT pg_reload_conf()", ct);

        // The server reloads it in the background.
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(30));
        var expected = isReadOnly ? "on" : "off";
        while (await db.Database.SqlQuery<string>($"SELECT current_setting('default_transaction_read_only') AS \"Value\"")
            .SingleAsync(timeout.Token) != expected)
        {
            await Task.Delay(TimeSpan.FromMilliseconds(100), timeout.Token);
        }
    }

    /// <summary>Waits until the worker has logged this, now or earlier.</summary>
    private static async Task WaitForWorkerLogAsync(DistributedApplication app, string message, CancellationToken ct)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(Timeout);
        var logs = app.Services.GetRequiredService<ResourceLoggerService>();
        var worker = app.Services.GetRequiredService<DistributedApplicationModel>().Resources
            .Single(r => r.Name == KontorfishResources.Worker);
        await foreach (var lines in logs.WatchAsync(worker).WithCancellation(timeout.Token))
        {
            if (lines.Any(line => line.Content.Contains(message, StringComparison.Ordinal)))
            {
                return;
            }
        }

        Assert.Fail($"The worker's log ended without: {message}");
    }

    private async Task WaitForHeartbeatAsync(CancellationToken ct)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(30));
        while (!File.Exists(sharedApp.WorkerHeartbeatFile))
        {
            await Task.Delay(TimeSpan.FromMilliseconds(100), timeout.Token);
        }
    }

    private static string Describe(JsonElement transaction) =>
        $"{transaction.GetProperty("title").GetString()} {transaction.GetProperty("date").GetString()}";

    /// <summary>Restarts the worker, which checks directly after starting, instead of waiting up to a minute for its next check.</summary>
    private static Task CheckNowAsync(DistributedApplication app, CancellationToken ct) =>
        RunAsync(app, KontorfishResources.Worker, KnownResourceCommands.RestartCommand, ct);

    private static async Task RunAsync(DistributedApplication app, string resource, string command, CancellationToken ct)
    {
        var result = await app.ResourceCommands.ExecuteCommandAsync(resource, command, ct);
        Assert.True(result.Success, $"{command} of {resource} failed.");
    }
}
