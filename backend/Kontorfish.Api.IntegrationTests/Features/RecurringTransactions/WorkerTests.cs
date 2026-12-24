using System.Text.Json;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Transactions;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.IntegrationTests.Features.RecurringTransactions;

/// <summary>What the worker does by itself. Tests can only make something due in the database.</summary>
public sealed class WorkerTests(SharedApp sharedApp)
{
    /// <summary>The worker checks every minute.</summary>
    private static readonly TimeSpan Timeout = TimeSpan.FromMinutes(2);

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
            await MakeDueAsync(db, later, today, ct);

            var afterwards = await WaitForTransactionsAsync(browser, account, 5, ct);
            Assert.Contains($"Later {today:yyyy-MM-dd}", afterwards.Select(Describe));
            Assert.DoesNotContain($"Missed {today:yyyy-MM-dd}", afterwards.Select(Describe));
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

    private static string Describe(JsonElement transaction) =>
        $"{transaction.GetProperty("title").GetString()} {transaction.GetProperty("date").GetString()}";

    private static async Task RunAsync(DistributedApplication app, string resource, string command, CancellationToken ct)
    {
        var result = await app.ResourceCommands.ExecuteCommandAsync(resource, command, ct);
        Assert.True(result.Success, $"{command} of {resource} failed.");
    }
}
