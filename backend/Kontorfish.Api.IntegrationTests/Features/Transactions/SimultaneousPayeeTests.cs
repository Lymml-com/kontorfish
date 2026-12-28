using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Payees;
using Kontorfish.Api.IntegrationTests.Features.RecurringTransactions;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.IntegrationTests.Features.Transactions;

/// <summary>Overlapping requests that name the same payee or remove mentions of it.</summary>
public sealed class SimultaneousPayeeTests(SharedApp sharedApp)
{
    [Fact]
    public async Task Requests_that_name_the_same_new_payee_all_succeed_and_share_it()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            for (var round = 0; round < 10; round++)
            {
                string[] spellings = [$"Shop {round}", $"SHOP {round}", $"shop {round}", $"sHOP {round} ", $" Shop {round}"];
                var edited = await PayeesApi.RecordAsync(browser, account, null, ct);

                var saved = await Task.WhenAll(
                    [
                        TransactionsApi.PutAsync(browser, edited, PayeesApi.Expense(account, $"SHOP {round}"), ct),
                        .. spellings.Select(name => TransactionsApi.PostAsync(browser, account, PayeesApi.Expense(account, name), ct)),
                    ]);

                Assert.Equal(
                    [HttpStatusCode.NoContent, .. spellings.Select(_ => HttpStatusCode.Created)],
                    saved.Select(response => response.StatusCode));
                Assert.Equal(round + 1, (await PayeesApi.ListAsync(app, ct)).Count);
            }

            await using var db = await Database.OpenAsync(app, ct);
            Assert.All(await MentionsAsync(db, ct), mentions => Assert.Equal(6, mentions));
        }
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Naming_a_payee_while_its_last_mention_is_removed_always_works(bool deletes)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var last = await PayeesApi.RecordAsync(browser, account, "Rewe", ct);
            for (var round = 0; round < 30; round++)
            {
                var version = await TransactionsApi.ReadVersionAsync(browser, last, ct);
                var removing = deletes
                    ? TransactionsApi.DeleteAsync(browser, last, ct, version)
                    : TransactionsApi.PutAsync(browser, last, PayeesApi.Expense(account, null), ct, version);
                var naming = PayeesApi.RecordAsync(browser, account, "Rewe", ct);

                using var removed = await removing;
                Assert.Equal(HttpStatusCode.NoContent, removed.StatusCode);
                last = await naming;
                Assert.Equal("Rewe", await PayeesApi.ReadAsync(browser, last, ct));
                Assert.Equal(["Rewe"], await PayeesApi.ListAsync(app, ct));
            }
        }
    }

    [Fact]
    public async Task Recurring_transactions_and_the_worker_never_lose_a_payee_that_others_stop_naming()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            await using var db = await Database.OpenAsync(app, ct);
            for (var round = 0; round < 20; round++)
            {
                var (shared, next) = ($"P{round}", $"P{round + 1}");
                var transaction = await PayeesApi.RecordAsync(browser, account, shared, ct);
                var weekly = RecurringTransactionsApi.Weekly(shared, TransactionsApi.Today.AddDays(7));
                var deleted = await RecurringTransactionsApi.SetUpAsync(browser, account, weekly, ct);
                var edited = await RecurringTransactionsApi.SetUpAsync(browser, account, weekly, ct);
                var due = await RecurringTransactionsApi.SetUpAsync(browser, account, weekly, ct);
                await db.RecurringTransactions.Where(r => r.Id == due)
                    .ExecuteUpdateAsync(update => update.SetProperty(r => r.NextDate, TransactionsApi.Today), ct);

                // What the worker does.
                await using var worker = await Database.OpenAsync(app, ct);
                var creating = worker.CreateDueAsync(due, TimeProvider.System, ct);
                var responses = await Task.WhenAll(
                    TransactionsApi.DeleteAsync(browser, transaction, ct),
                    RecurringTransactionsApi.DeleteAsync(browser, deleted, ct),
                    RecurringTransactionsApi.PutAsync(
                        browser, edited, RecurringTransactionsApi.Edit(account, next, TransactionsApi.Today.AddDays(7)), ct),
                    // Rejected if the worker has moved it on since the version was read.
                    RecurringTransactionsApi.DeleteAsync(browser, due, ct),
                    RecurringTransactionsApi.PostAsync(
                        browser, account, RecurringTransactionsApi.Weekly(next.ToLowerInvariant(), TransactionsApi.Today), ct));
                await creating;

                Assert.Equal(
                    [HttpStatusCode.NoContent, HttpStatusCode.NoContent, HttpStatusCode.NoContent, HttpStatusCode.Created],
                    ((HttpResponseMessage[])[.. responses[..3], responses[4]]).Select(r => r.StatusCode));
                Assert.True(responses[3].StatusCode is HttpStatusCode.NoContent or HttpStatusCode.Conflict, $"{responses[3]}");
                Assert.DoesNotContain(0, await MentionsAsync(db, ct));
                Assert.False(await db.Transactions.AnyAsync(t => t.PayeeId == null, ct));
                Assert.False(await db.RecurringTransactions.AnyAsync(r => r.PayeeId == null, ct));
            }
        }
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task A_recurring_transaction_that_stops_naming_a_payee_waits_for_whoever_names_it(bool deletes)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var next = TransactionsApi.Today.AddDays(7);
            var rule = await RecurringTransactionsApi.SetUpAsync(browser, account, RecurringTransactionsApi.Weekly("Rewe", next), ct);
            var edited = await PayeesApi.RecordAsync(browser, account, null, ct);
            var version = await RecurringTransactionsApi.ReadVersionAsync(browser, rule, ct);

            // What an edit of a transaction does, held up before it is committed.
            await using var db = await Database.OpenAsync(app, ct);
            await using var naming = await db.Database.BeginTransactionAsync(ct);
            await db.LockSidesAsync(edited, ct);
            var payee = await db.FindOrCreatePayeeAsync(account, "Rewe", ct);
            await db.Transactions.Where(t => t.Id == edited).ExecuteUpdateAsync(update => update.SetPayee(payee), ct);
            var removing = deletes
                ? RecurringTransactionsApi.DeleteAsync(browser, rule, ct, version)
                : RecurringTransactionsApi.PutAsync(browser, rule, RecurringTransactionsApi.Edit(account, null, next), ct, version);
            await Task.Delay(TimeSpan.FromMilliseconds(500), ct);
            Assert.False(removing.IsCompleted);
            await naming.CommitAsync(ct);

            using var removed = await removing;
            Assert.Equal(HttpStatusCode.NoContent, removed.StatusCode);
            Assert.Equal("Rewe", await PayeesApi.ReadAsync(browser, edited, ct));
        }
    }

    [Fact]
    public async Task Naming_a_payee_waits_for_whoever_deletes_it_and_then_creates_it_again()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var last = await PayeesApi.RecordAsync(browser, account, "Rewe", ct);

            // What a deletion does, held up before it is committed.
            await using var db = await Database.OpenAsync(app, ct);
            await using var deleting = await db.Database.BeginTransactionAsync(ct);
            var payee = (await db.LockSidesAsync(last, ct))!.Transaction;
            await db.LockPayeesAsync([payee.PayeeWorkspaceId!.Value], ct);
            await db.Transactions.Where(t => t.Id == last).ExecuteDeleteAsync(ct);
            await db.DeleteUnusedPayeesAsync([payee.PayeeId!.Value], ct);
            var naming = PayeesApi.RecordAsync(browser, account, "REWE", ct);
            await Task.Delay(TimeSpan.FromMilliseconds(500), ct);
            Assert.False(naming.IsCompleted);
            await deleting.CommitAsync(ct);

            Assert.Equal("REWE", await PayeesApi.ReadAsync(browser, await naming, ct));
            Assert.Equal(["REWE"], await PayeesApi.ListAsync(app, ct));
        }
    }

    [Theory]
    [InlineData(true, false)]
    [InlineData(false, false)]
    [InlineData(true, true)]
    [InlineData(false, true)]
    public async Task Saving_by_ID_waits_for_whoever_deletes_the_payee_and_is_then_rejected(bool creates, bool recurring)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var last = await PayeesApi.RecordAsync(browser, account, "Rewe", ct);
            var edited = await OverlappingRequests.IdOfAsync(
                OverlappingRequests.NameAsync(browser, account, "Edeka", recurring, ct), ct);
            var rewe = await PayeesApi.FindIdAsync(browser, "Rewe", ct);

            // What a deletion does, held up before it is committed.
            await using var db = await Database.OpenAsync(app, ct);
            await using var deleting = await db.Database.BeginTransactionAsync(ct);
            var deleted = (await db.LockSidesAsync(last, ct))!.Transaction;
            await db.LockPayeesAsync([deleted.PayeeWorkspaceId!.Value], ct);
            await db.Transactions.Where(t => t.Id == last).ExecuteDeleteAsync(ct);
            await db.DeleteUnusedPayeesAsync([rewe], ct);
            var saving = OverlappingRequests.SaveByIdAsync(browser, account, rewe, creates ? null : edited, recurring, ct);
            await db.UntilWaitingAsync(ct, saving);
            await deleting.CommitAsync(ct);

            using var rejected = await saving;
            Assert.Equal(["#/payeeId payee.unknown {}"], await InputErrors.ReadAsync(rejected, ct));
            Assert.Equal(
                [recurring ? ("Edeka", 0, 1) : ("Edeka", 1, 0)], await PayeesApi.ListWithMentionsAsync(browser, ct));
        }
    }

    [Fact]
    public async Task Saving_by_ID_while_the_last_mention_is_removed_leaves_no_payee_unused_or_missing()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            await using var db = await Database.OpenAsync(app, ct);
            for (var round = 0; round < 20; round++)
            {
                var last = await PayeesApi.RecordAsync(browser, account, $"P{round}", ct);
                var edited = await PayeesApi.RecordAsync(browser, account, $"Q{round}", ct);
                var payee = await PayeesApi.FindIdAsync(browser, $"P{round}", ct);
                var rule = await RecurringTransactionsApi.SetUpAsync(
                    browser, account, RecurringTransactionsApi.Weekly($"R{round}", OverlappingRequests.NextWeek), ct);

                var responses = await Task.WhenAll(
                    TransactionsApi.DeleteAsync(browser, last, ct),
                    TransactionsApi.PostAsync(browser, account, PayeesApi.Expense(account, payee), ct),
                    TransactionsApi.PutAsync(browser, edited, PayeesApi.Expense(account, payee), ct),
                    OverlappingRequests.SaveByIdAsync(browser, account, payee, null, recurring: true, ct),
                    OverlappingRequests.SaveByIdAsync(browser, account, payee, rule, recurring: true, ct));

                Assert.Equal(HttpStatusCode.NoContent, responses[0].StatusCode);
                Assert.True(responses[1].StatusCode is HttpStatusCode.Created or HttpStatusCode.BadRequest, $"{responses[1]}");
                Assert.True(responses[2].StatusCode is HttpStatusCode.NoContent or HttpStatusCode.BadRequest, $"{responses[2]}");
                Assert.True(responses[3].StatusCode is HttpStatusCode.Created or HttpStatusCode.BadRequest, $"{responses[3]}");
                Assert.True(responses[4].StatusCode is HttpStatusCode.NoContent or HttpStatusCode.BadRequest, $"{responses[4]}");
                Assert.DoesNotContain(0, await MentionsAsync(db, ct));
                Assert.False(await db.Transactions.AnyAsync(t => t.PayeeId == null, ct));
                Assert.False(await db.RecurringTransactions.AnyAsync(r => r.PayeeId == null, ct));
            }
        }
    }

    [Fact]
    public async Task Removing_the_last_mention_waits_for_whoever_names_the_payee_and_then_keeps_it()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var last = await PayeesApi.RecordAsync(browser, account, "Rewe", ct);
            var edited = await PayeesApi.RecordAsync(browser, account, null, ct);
            var version = await TransactionsApi.ReadVersionAsync(browser, last, ct);

            // What an edit does, held up before it is committed.
            await using var db = await Database.OpenAsync(app, ct);
            await using var naming = await db.Database.BeginTransactionAsync(ct);
            await db.LockSidesAsync(edited, ct);
            var payee = await db.FindOrCreatePayeeAsync(account, "Rewe", ct);
            await db.Transactions.Where(t => t.Id == edited).ExecuteUpdateAsync(update => update.SetPayee(payee), ct);
            var deleting = TransactionsApi.DeleteAsync(browser, last, ct, version);
            await Task.Delay(TimeSpan.FromMilliseconds(500), ct);
            Assert.False(deleting.IsCompleted);
            await naming.CommitAsync(ct);

            using var deleted = await deleting;
            Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
            Assert.Equal("Rewe", await PayeesApi.ReadAsync(browser, edited, ct));
        }
    }

    [Fact]
    public async Task Transactions_that_swap_their_payees_do_not_block_each_other()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var first = await PayeesApi.RecordAsync(browser, account, "Rewe", ct);
            var second = await PayeesApi.RecordAsync(browser, account, "Edeka", ct);
            for (var round = 0; round < 20; round++)
            {
                var (toFirst, toSecond) = round % 2 == 0 ? ("Edeka", "Rewe") : ("Rewe", "Edeka");
                await Task.WhenAll(
                    PayeesApi.SetAsync(browser, first, account, toFirst, ct),
                    PayeesApi.SetAsync(browser, second, account, toSecond, ct));

                Assert.Equal(toFirst, await PayeesApi.ReadAsync(browser, first, ct));
                Assert.Equal(toSecond, await PayeesApi.ReadAsync(browser, second, ct));
                Assert.Equal(["Edeka", "Rewe"], await PayeesApi.ListAsync(app, ct));
            }
        }
    }

    [Fact]
    public async Task Changing_everything_at_once_leaves_no_payee_unused_or_missing()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
            var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);
            var rule = await RecurringTransactionsApi.SetUpAsync(browser, account, RecurringTransactionsApi.Weekly("P0", TransactionsApi.Today), ct);
            await using var db = await Database.OpenAsync(app, ct);
            var created = await db.CreatedBy(rule).Select(t => t.Id).SingleAsync(ct);
            for (var round = 0; round < 25; round++)
            {
                var (now, next) = ($"P{round}", $"P{round + 1}");
                var entered = await PayeesApi.RecordAsync(browser, account, now, ct);
                var toTransfer = await PayeesApi.RecordAsync(browser, account, now, ct);
                // So that the change to all also creates one with the old payee first.
                await db.RecurringTransactions.Where(r => r.Id == rule)
                    .ExecuteUpdateAsync(update => update.SetProperty(r => r.NextDate, TransactionsApi.Today), ct);

                var responses = await Task.WhenAll(
                    RecurringTransactionsApi.PutAsync(browser, rule, RecurringTransactionsApi.Edit(account, next, TransactionsApi.Today.AddDays(7)), ct),
                    TransactionsApi.PutAsync(browser, created, PayeesApi.Expense(account, now), ct),
                    TransactionsApi.PutAsync(browser, entered, PayeesApi.Expense(savings, next), ct),
                    TransactionsApi.PutAsync(
                        browser,
                        toTransfer,
                        new { accountId = account, otherAccountId = savings, amount = -1, date = "2026-12-01", title = "Plan", timeZone = "UTC" },
                        ct),
                    TransactionsApi.PostAsync(browser, account, PayeesApi.Expense(account, next), ct));

                // Only the rule and its transaction can be changed by two of them, or by the worker.
                Assert.All(responses[..2], r => Assert.True(r.StatusCode is HttpStatusCode.NoContent or HttpStatusCode.Conflict, $"{r}"));
                Assert.Equal(
                    [HttpStatusCode.NoContent, HttpStatusCode.NoContent, HttpStatusCode.Created], responses[2..].Select(r => r.StatusCode));
                Assert.DoesNotContain(0, await MentionsAsync(db, ct));
                Assert.False(await db.Transactions.AnyAsync(t => t.PayeeId == null && t.OtherSideId == null, ct));
            }
        }
    }

    /// <summary>How many transactions and recurring transactions name each payee.</summary>
    private static Task<List<int>> MentionsAsync(KontorfishDbContext db, CancellationToken ct) =>
        db.Payees
            .Select(payee => db.Transactions.Count(t => t.PayeeId == payee.Id) + db.RecurringTransactions.Count(r => r.PayeeId == payee.Id))
            .ToListAsync(ct);
}
