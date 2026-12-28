using System.Text.Json;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Authentication;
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
            await StopWithoutHeartbeatAsync(app, ct);
            // Once this one is created, the worker has checked again.
            await MakeDueAsync(db, later, today, ct);
            await RunAsync(app, KontorfishResources.Worker, KnownResourceCommands.StartCommand, ct);

            var afterwards = await WaitForTransactionsAsync(browser, account, 5, ct);
            Assert.Contains($"Later {today:yyyy-MM-dd}", afterwards.Select(Describe));
            Assert.DoesNotContain($"Missed {today:yyyy-MM-dd}", afterwards.Select(Describe));
            // From this check, in which the broken one failed again.
            await WaitForHeartbeatAsync(sharedApp.WorkerHeartbeatFile, ct);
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

            await WaitForHeartbeatAsync(sharedApp.WorkerHeartbeatFile, ct);
            Assert.Equal(before, await db.Transactions.Select(t => t.Id).ToListAsync(ct));
        }
    }

    [Fact]
    public async Task There_is_no_heartbeat_while_the_database_is_read_only()
    {
        const string alterDatabase = $"ALTER DATABASE {KontorfishResources.Database}";
        var ct = TestContext.Current.CancellationToken;
        var files = Directory.CreateTempSubdirectory();
        try
        {
            var heartbeatFile = Path.Combine(files.FullName, "worker-heartbeat");
            await using var app = await KontorfishApp.StartAsync(
                builder => KontorfishApp.ConfigureWorker(builder, heartbeatFile).WithExplicitStart(), ct);
            await KontorfishApp.WaitForHealthyAsync(app, KontorfishResources.Api, ct);
            using var browser = KontorfishApp.CreateBrowser(app);
            using var signUp = await FirstUser.PostSignUpAsync(browser, FirstUser.Email, FirstUser.Password, ct);
            signUp.EnsureSuccessStatusCode();
            await FirstUser.SignInAsync(browser, ct);
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var rent = await SetUpWeeklyAsync(browser, account, "Rent", ct);
            await using var db = await Database.OpenAsync(app, ct);
            // Stays open, because the setting only applies to new connections: this one can still change it back.
            await db.Database.OpenConnectionAsync(ct);
            await MakeDueAsync(db, rent, TransactionsApi.Today, ct);

            await db.Database.ExecuteSqlRawAsync($"{alterDatabase} SET default_transaction_read_only = on", ct);
            await RunAsync(app, KontorfishResources.Worker, KnownResourceCommands.StartCommand, ct);
            await WaitForWorkerLogAsync(app, "No transaction can be created at all.", ct);
            Assert.False(File.Exists(heartbeatFile));

            await db.Database.ExecuteSqlRawAsync($"{alterDatabase} RESET default_transaction_read_only", ct);
            await CheckNowAsync(app, ct);
            await WaitForHeartbeatAsync(heartbeatFile, ct);
            Assert.Single(await WaitForTransactionsAsync(browser, account, 1, ct));
        }
        finally
        {
            files.Delete(recursive: true);
        }
    }

    [Fact]
    public async Task What_the_worker_creates_follows_an_edit_and_makes_an_open_form_outdated()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var other = await TransactionsApi.CreateAccountAsync(browser, ct, name: "Other");
            var today = TransactionsApi.Today;
            var id = await SetUpWeeklyAsync(browser, account, "Rent", ct);
            using var edited = await EditAsync(browser, id, other, -2_000, "Flat", today.AddDays(7), ct);
            Assert.Equal(HttpStatusCode.NoContent, edited.StatusCode);
            await using var db = await Database.OpenAsync(app, ct);
            uint openedVersion;
            // The version of a form that was opened just before the worker comes.
            await using (var opening = await db.Database.BeginTransactionAsync(ct))
            {
                await MakeDueAsync(db, id, today.AddDays(-7), ct);
                openedVersion = await db.RecurringTransactions.Where(r => r.Id == id).Select(r => r.Version).SingleAsync(ct);
                await opening.CommitAsync(ct);
            }

            await CheckNowAsync(app, ct);

            var created = await WaitForTransactionsAsync(browser, other, 2, ct);
            Assert.Equal([$"Flat {today:yyyy-MM-dd}", $"Flat {today.AddDays(-7):yyyy-MM-dd}"], created.Select(Describe));
            Assert.All(created, transaction => Assert.Equal(-2_000, transaction.GetProperty("amount").GetInt64()));

            using var rejected = await EditAsync(browser, id, other, -3_000, "Flat", today.AddDays(-7), ct, openedVersion);
            using var kept = await RecurringTransactionsApi.DeleteAsync(browser, id, ct, openedVersion);

            Assert.Equal([HttpStatusCode.Conflict, HttpStatusCode.Conflict], [rejected.StatusCode, kept.StatusCode]);
            var unchanged = await WaitForTransactionsAsync(browser, other, 2, ct);
            Assert.Equal(created.Select(transaction => transaction.GetRawText()), unchanged.Select(transaction => transaction.GetRawText()));
            var rule = await RecurringTransactionsApi.ReadAsync(browser, id, ct);
            Assert.Equal(-2_000, rule.GetProperty("amount").GetInt64());
            Assert.Equal($"{today.AddDays(7):yyyy-MM-dd}", rule.GetProperty("nextDate").GetString());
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

    [Fact]
    public async Task Two_workers_find_and_create_payees_by_the_same_rules_as_a_request()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
            var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);
            await PayeesApi.RecordAsync(browser, savings, "Rewe", ct);
            await using var db = await Database.OpenAsync(app, ct);
            await RunAsync(app, KontorfishResources.Worker, KnownResourceCommands.StopCommand, ct);
            string[] payees = ["REWE", "savings", "Gym", "GYM"];
            for (var i = 0; i < 20; i++)
            {
                var rule = await RecurringTransactionsApi.SetUpAsync(
                    browser, account, RecurringTransactionsApi.Weekly(payees[i % payees.Length], TransactionsApi.Today.AddDays(7)), ct);
                await MakeDueAsync(db, rule, TransactionsApi.Today, ct);
            }

            await Task.WhenAll(
                RunAsync(app, KontorfishResources.Worker, KnownResourceCommands.StartCommand, ct),
                RunAsync(app, OtherWorker.Name, KnownResourceCommands.StartCommand, ct));

            var created = await WaitForTransactionsAsync(browser, account, 20, ct);
            await RunAsync(app, OtherWorker.Name, KnownResourceCommands.StopCommand, ct);
            var perPayee = created.CountBy(t => t.GetProperty("payee").GetString()!.ToUpperInvariant()).OrderBy(pair => pair.Key);
            Assert.Equal([new("GYM", 10), new("REWE", 5), new("SAVINGS", 5)], perPayee);
            Assert.Equal(5, created.Count(t => t.GetProperty("payee").GetString() == "Rewe"));
            Assert.Equal(3, (await PayeesApi.ListAsync(app, ct)).Count);
            // The payee's name didn't make it a transfer.
            Assert.Single((await TransfersApi.ReadAsync(browser, savings, ct)).Transactions);
        }
    }

    [Fact]
    public async Task Two_workers_create_both_sides_of_every_missed_transfer_once()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var checking = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
            var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);
            var today = TransactionsApi.Today;
            await using var db = await Database.OpenAsync(app, ct);
            await RunAsync(app, KontorfishResources.Worker, KnownResourceCommands.StopCommand, ct);
            for (var i = 0; i < 10; i++)
            {
                // In both directions, so that the workers also add to the same Accounts in the opposite order.
                var (own, other) = i % 2 == 0 ? (checking, savings) : (savings, checking);
                await MakeDueAsync(db, await SetUpWeeklyAsync(browser, own, $"Plan {i}", ct, other), today.AddDays(-7), ct);
            }

            await Task.WhenAll(
                RunAsync(app, KontorfishResources.Worker, KnownResourceCommands.StartCommand, ct),
                RunAsync(app, OtherWorker.Name, KnownResourceCommands.StartCommand, ct));

            string[] expected =
                [.. Enumerable.Range(0, 10).SelectMany(i => new[] { today.AddDays(-7), today }.Select(day => $"Plan {i} {day:yyyy-MM-dd}"))];
            var inChecking = await WaitForTransactionsAsync(browser, checking, expected.Length, ct);
            var inSavings = await WaitForTransactionsAsync(browser, savings, expected.Length, ct);
            await RunAsync(app, OtherWorker.Name, KnownResourceCommands.StopCommand, ct);
            foreach (var (listed, sign) in new[] { (inChecking, -1), (inSavings, 1) })
            {
                Assert.Equal(expected, listed.Select(Describe).Order());
                Assert.All(listed, side => Assert.Equal(
                    side.GetProperty("title").GetString()![^1] % 2 == 0 ? sign * 1_000 : sign * -1_000,
                    side.GetProperty("amount").GetInt64()));
            }
        }
    }

    private static Task<Guid> SetUpWeeklyAsync(
        HttpClient browser, Guid account, string title, CancellationToken ct, Guid? otherAccountId = null) =>
        RecurringTransactionsApi.SetUpAsync(
            browser,
            account,
            new
            {
                amount = -1_000,
                title,
                otherAccountId,
                intervalCount = 1,
                intervalUnit = "weeks",
                firstDate = TransactionsApi.Today.AddDays(7),
                timeZone = "Etc/UTC",
            },
            ct);

    /// <summary>Changes the amount of all transactions and keeps the interval.</summary>
    private static Task<HttpResponseMessage> EditAsync(
        HttpClient browser, Guid id, Guid accountId, long amount, string title, DateOnly nextDate, CancellationToken ct, uint? version = null) =>
        RecurringTransactionsApi.PutAsync(
            browser,
            id,
            new
            {
                accountId,
                amount,
                title,
                intervalCount = 1,
                intervalUnit = "weeks",
                nextDate,
                applyTo = "all",
            },
            ct,
            version);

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

    private static async Task WaitForHeartbeatAsync(string file, CancellationToken ct)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(30));
        while (!File.Exists(file))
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
