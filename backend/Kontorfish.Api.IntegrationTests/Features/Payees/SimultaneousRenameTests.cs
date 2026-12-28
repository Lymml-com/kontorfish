using System.Text.Json;
using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.RecurringTransactions;
using Kontorfish.Api.IntegrationTests.Features.Transactions;
using Microsoft.EntityFrameworkCore;
using static Kontorfish.Api.IntegrationTests.Features.Payees.OverlappingRequests;

namespace Kontorfish.Api.IntegrationTests.Features.Payees;

/// <summary>
/// Requests that overlap with renaming a payee. A test holds a row that the first request needs next, so that it stops with
/// its other locks taken, until the second one waits, too.
/// </summary>
public sealed class SimultaneousRenameTests(SharedApp sharedApp)
{
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task A_mention_that_is_added_first_gets_the_new_name_too(bool recurring)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser, account, payee) = await SetUpAsync(ct);
        using (browser)
        {
            await using var holder = await Database.OpenAsync(app, ct);
            await using var holding = await HoldPayeesAsync(holder, app, account, ct);
            var naming = NameAsync(browser, account, "rwe", recurring, ct);
            await holder.UntilWaitingAsync(ct, naming);
            var renaming = PayeesApi.RenameAsync(browser, payee, "Rewe", ct);
            await holder.UntilWaitingAsync(ct, naming, renaming);
            await holding.CommitAsync(ct);

            Assert.Equal([HttpStatusCode.Created, HttpStatusCode.NoContent], await StatusesAsync(naming, renaming));
            Assert.Equal(["Rewe"], await PayeesApi.ListAsync(app, ct));
            await AssertMentionsAsync(app, payee, 2, ct);
        }
    }

    [Theory]
    [InlineData("Rewe", false, "Rewe")]
    [InlineData("Rewe", true, "Rewe")]
    [InlineData("Rwe", false, "Rewe", "Rwe")]
    [InlineData("Rwe", true, "Rewe", "Rwe")]
    public async Task A_mention_that_is_added_during_a_rename_finds_the_new_name_and_creates_the_old_one_again(
        string name, bool recurring, params string[] payees)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser, account, payee) = await SetUpAsync(ct);
        using (browser)
        {
            await using var holder = await Database.OpenAsync(app, ct);
            await using var holding = await HoldPayeeAsync(holder, payee, ct);
            var renaming = PayeesApi.RenameAsync(browser, payee, "Rewe", ct);
            await holder.UntilWaitingAsync(ct, renaming);
            var naming = NameAsync(browser, account, name, recurring, ct);
            await holder.UntilWaitingAsync(ct, renaming, naming);
            await holding.CommitAsync(ct);

            Assert.Equal([HttpStatusCode.NoContent, HttpStatusCode.Created], await StatusesAsync(renaming, naming));
            Assert.Equal(payees, await PayeesApi.ListAsync(app, ct));
            await AssertNoneUnusedAsync(app, ct);
        }
    }

    [Theory]
    [InlineData(null, "Rwe", false)]
    [InlineData(null, "Rwe", true)]
    [InlineData("Rwe", "Edeka", false)]
    [InlineData("Rwe", "Edeka", true)]
    [InlineData("Rwe", "Rwe", false)]
    [InlineData("Rwe", "Rwe", true)]
    public async Task An_edit_that_comes_first_is_saved_and_the_rename_follows(string? before, string after, bool recurring)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser, account, payee) = await SetUpAsync(ct);
        using (browser)
        {
            var edited = await IdOfAsync(NameAsync(browser, account, before, recurring, ct), ct);
            await using var holder = await Database.OpenAsync(app, ct);
            await using var holding = await HoldPayeesAsync(holder, app, account, ct);
            var editing = EditAsync(browser, account, edited, after, recurring, ct);
            await holder.UntilWaitingAsync(ct, editing);
            var renaming = PayeesApi.RenameAsync(browser, payee, "Rewe", ct);
            await holder.UntilWaitingAsync(ct, editing, renaming);
            await holding.CommitAsync(ct);

            Assert.Equal([HttpStatusCode.NoContent, HttpStatusCode.NoContent], await StatusesAsync(editing, renaming));
            Assert.Equal(after == "Edeka" ? ["Edeka", "Rewe"] : ["Rewe"], await PayeesApi.ListAsync(app, ct));
            await AssertMentionsAsync(app, payee, after == "Edeka" ? 1 : 2, ct);
        }
    }

    [Theory]
    [InlineData(false, false)]
    [InlineData(false, true)]
    [InlineData(true, false)]
    [InlineData(true, true)]
    public async Task An_edit_or_deletion_during_a_rename_is_saved_and_the_old_name_does_not_come_back(bool deletes, bool recurring)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser, account, payee) = await SetUpAsync(ct);
        using (browser)
        {
            var mention = await IdOfAsync(NameAsync(browser, account, "Rwe", recurring, ct), ct);
            await using var holder = await Database.OpenAsync(app, ct);
            await using var holding = await HoldPayeeAsync(holder, payee, ct);
            var renaming = PayeesApi.RenameAsync(browser, payee, "Rewe", ct);
            await holder.UntilWaitingAsync(ct, renaming);
            var changing = deletes
                ? DeleteAsync(browser, mention, recurring, ct)
                : SaveByIdAsync(browser, account, payee, mention, recurring, ct);
            await holder.UntilWaitingAsync(ct, renaming, changing);
            await holding.CommitAsync(ct);

            Assert.Equal([HttpStatusCode.NoContent, HttpStatusCode.NoContent], await StatusesAsync(renaming, changing));
            Assert.Equal(["Rewe"], await PayeesApi.ListAsync(app, ct));
            await AssertMentionsAsync(app, payee, deletes ? 1 : 2, ct);
        }
    }

    [Theory]
    [InlineData(true, false)]
    [InlineData(false, false)]
    [InlineData(true, true)]
    [InlineData(false, true)]
    public async Task Saving_by_ID_during_a_rename_uses_the_renamed_payee(bool creates, bool recurring)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser, account, payee) = await SetUpAsync(ct);
        using (browser)
        {
            var edited = creates ? (Guid?)null : await IdOfAsync(NameAsync(browser, account, "Edeka", recurring, ct), ct);
            await using var holder = await Database.OpenAsync(app, ct);
            await using var holding = await HoldPayeeAsync(holder, payee, ct);
            var renaming = PayeesApi.RenameAsync(browser, payee, "Rewe", ct);
            await holder.UntilWaitingAsync(ct, renaming);
            var saving = SaveByIdAsync(browser, account, payee, edited, recurring, ct);
            await holder.UntilWaitingAsync(ct, renaming, saving);
            await holding.CommitAsync(ct);

            Assert.Equal(
                [HttpStatusCode.NoContent, creates ? HttpStatusCode.Created : HttpStatusCode.NoContent],
                await StatusesAsync(renaming, saving));
            Assert.Equal(["Rewe"], await PayeesApi.ListAsync(app, ct));
            await AssertMentionsAsync(app, payee, 2, ct);
        }
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task A_payee_whose_last_mention_is_deleted_first_is_not_found(bool recurring)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var last = await IdOfAsync(NameAsync(browser, account, "Rwe", recurring, ct), ct);
            var payee = await PayeesApi.FindIdAsync(browser, "Rwe", ct);
            await using var holder = await Database.OpenAsync(app, ct);
            await using var holding = await HoldPayeesAsync(holder, app, account, ct);
            var deleting = DeleteAsync(browser, last, recurring, ct);
            await holder.UntilWaitingAsync(ct, deleting);
            var renaming = PayeesApi.RenameAsync(browser, payee, "Rewe", ct);
            await holder.UntilWaitingAsync(ct, deleting, renaming);
            await holding.CommitAsync(ct);

            Assert.Equal([HttpStatusCode.NoContent, HttpStatusCode.NotFound], await StatusesAsync(deleting, renaming));
            Assert.Empty(await PayeesApi.ListAsync(app, ct));
        }
    }

    [Fact]
    public async Task A_rename_does_not_wait_for_the_worker_and_what_it_creates_gets_the_new_name_too()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser, account, payee) = await SetUpAsync(ct);
        using (browser)
        {
            var rule = await IdOfAsync(NameAsync(browser, account, "Rwe", true, ct), ct);
            await using var worker = await Database.OpenAsync(app, ct);
            await using var creating = await worker.Database.BeginTransactionAsync(ct);
            await CreateDueTodayAsync(worker, rule, ct);

            Assert.Equal([HttpStatusCode.NoContent], await StatusesAsync(PayeesApi.RenameAsync(browser, payee, "Rewe", ct)));
            await creating.CommitAsync(ct);

            Assert.Equal(["Rewe"], await PayeesApi.ListAsync(app, ct));
            await AssertMentionsAsync(app, payee, 3, ct);
        }
    }

    [Fact]
    public async Task The_worker_does_not_wait_for_a_rename_and_what_it_creates_gets_the_new_name_too()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser, account, payee) = await SetUpAsync(ct);
        using (browser)
        {
            var rule = await IdOfAsync(NameAsync(browser, account, "Rwe", true, ct), ct);
            await using var holder = await Database.OpenAsync(app, ct);
            await using var holding = await HoldPayeeAsync(holder, payee, ct);
            var renaming = PayeesApi.RenameAsync(browser, payee, "Rewe", ct);
            await holder.UntilWaitingAsync(ct, renaming);
            await using var worker = await Database.OpenAsync(app, ct);
            await using (var creating = await worker.Database.BeginTransactionAsync(ct))
            {
                await CreateDueTodayAsync(worker, rule, ct);
                await creating.CommitAsync(ct);
            }

            await holder.UntilWaitingAsync(ct, renaming);
            await holding.CommitAsync(ct);

            Assert.Equal([HttpStatusCode.NoContent], await StatusesAsync(renaming));
            Assert.Equal(["Rewe"], await PayeesApi.ListAsync(app, ct));
            await AssertMentionsAsync(app, payee, 3, ct);
        }
    }

    [Fact]
    public async Task A_rename_does_not_wait_for_what_names_the_payee()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser, account, payee) = await SetUpAsync(ct);
        using (browser)
        {
            var transaction = await PayeesApi.RecordAsync(browser, account, "Rwe", ct);
            var rule = await IdOfAsync(NameAsync(browser, account, "Rwe", true, ct), ct);
            await using var holder = await Database.OpenAsync(app, ct);
            await using var holding = await HoldRecurringTransactionAsync(holder, rule, ct);
            await holder.LockSidesAsync(transaction, ct);

            Assert.Equal([HttpStatusCode.NoContent], await StatusesAsync(PayeesApi.RenameAsync(browser, payee, "Rewe", ct)));

            Assert.Equal(["Rewe"], await PayeesApi.ListAsync(app, ct));
        }
    }

    [Fact]
    public async Task Of_two_renames_of_the_same_version_the_second_is_outdated()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser, _, payee) = await SetUpAsync(ct);
        using (browser)
        {
            await using var holder = await Database.OpenAsync(app, ct);
            await using var holding = await HoldPayeeAsync(holder, payee, ct);
            var first = PayeesApi.RenameAsync(browser, payee, "Rewe", ct);
            await holder.UntilWaitingAsync(ct, first);
            var second = PayeesApi.RenameAsync(browser, payee, "Edeka", ct);
            await holder.UntilWaitingAsync(ct, first, second);
            await holding.CommitAsync(ct);

            Assert.Equal([HttpStatusCode.NoContent, HttpStatusCode.Conflict], await StatusesAsync(first, second));
            Assert.Equal(["Rewe"], await PayeesApi.ListAsync(app, ct));
        }
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task A_name_that_an_overlapping_request_takes_first_is_rejected(bool byRename)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser, account, payee) = await SetUpAsync(ct);
        using (browser)
        {
            if (byRename)
            {
                await PayeesApi.RecordAsync(browser, account, "Edeka", ct);
            }

            await using var holder = await Database.OpenAsync(app, ct);
            await using var holding = await HoldPayeesAsync(holder, app, account, ct);
            var first = byRename
                ? PayeesApi.RenameAsync(browser, await PayeesApi.FindIdAsync(browser, "Edeka", ct), "Rewe", ct)
                : NameAsync(browser, account, "Rewe", false, ct);
            await holder.UntilWaitingAsync(ct, first);
            var second = PayeesApi.RenameAsync(browser, payee, "REWE", ct);
            await holder.UntilWaitingAsync(ct, first, second);
            await holding.CommitAsync(ct);

            Assert.Equal(byRename ? HttpStatusCode.NoContent : HttpStatusCode.Created, Assert.Single(await StatusesAsync(first)));
            using var rejected = await second;
            var taken = await PayeesApi.FindIdAsync(browser, "Rewe", ct);
            Assert.Equal([$$"""#/name name.takenByPayee {"id":"{{taken}}","name":"Rewe"}"""], await InputErrors.ReadAsync(rejected, ct));
            Assert.Equal(["Rewe", "Rwe"], await PayeesApi.ListAsync(app, ct));
        }
    }

    [Fact]
    public async Task Renaming_during_every_other_change_never_fails_and_creates_nothing_twice()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser, account, payee) = await SetUpAsync(ct);
        using (browser)
        {
            var next = NextWeek;
            await PayeesApi.RecordAsync(browser, account, "Edeka", ct);
            var other = await PayeesApi.FindIdAsync(browser, "Edeka", ct);
            await using var db = await Database.OpenAsync(app, ct);
            for (var round = 0; round < 20; round++)
            {
                var (now, first, second) = ((await ReadNameAsync(browser, payee, ct))!, $"A{round}", $"B{round}");
                var edited = await PayeesApi.RecordAsync(browser, account, now, ct);
                var kept = await PayeesApi.RecordAsync(browser, account, now, ct);
                var deleted = await PayeesApi.RecordAsync(browser, account, now, ct);
                var weekly = RecurringTransactionsApi.Weekly(now, next);
                var due = await RecurringTransactionsApi.SetUpAsync(browser, account, weekly, ct);
                var editedRule = await RecurringTransactionsApi.SetUpAsync(browser, account, weekly, ct);
                var keptRule = await RecurringTransactionsApi.SetUpAsync(browser, account, weekly, ct);
                var deletedRule = await RecurringTransactionsApi.SetUpAsync(browser, account, weekly, ct);
                await db.RecurringTransactions.Where(r => r.Id == due)
                    .ExecuteUpdateAsync(update => update.SetProperty(r => r.NextDate, TransactionsApi.Today), ct);

                var working = RecurringTransactionsApi.CreateDueAsync(app, due, ct);
                var changing = Task.WhenAll(
                    TransactionsApi.PutAsync(browser, edited, PayeesApi.Expense(account, first), ct),
                    TransactionsApi.DeleteAsync(browser, deleted, ct),
                    RecurringTransactionsApi.PutAsync(browser, editedRule, RecurringTransactionsApi.Edit(account, "Edeka", next), ct),
                    RecurringTransactionsApi.DeleteAsync(browser, deletedRule, ct),
                    PayeesApi.RenameAsync(browser, payee, first, ct),
                    PayeesApi.RenameAsync(browser, payee, second, ct),
                    PayeesApi.RenameAsync(browser, other, second, ct));
                var keeping = Task.WhenAll(
                    SaveByIdAsync(browser, account, payee, kept, false, ct),
                    SaveByIdAsync(browser, account, payee, keptRule, true, ct));
                var naming = Task.WhenAll(
                    NameAsync(browser, account, now, false, ct),
                    NameAsync(browser, account, first, false, ct),
                    NameAsync(browser, account, now, true, ct),
                    NameAsync(browser, account, second, true, ct));

                Assert.All(await naming, response => Assert.Equal(HttpStatusCode.Created, response.StatusCode));
                // Outdated or taken, depending on which one came first.
                Assert.All(await changing, response => Assert.True(
                    response.StatusCode is HttpStatusCode.NoContent or HttpStatusCode.Conflict or HttpStatusCode.BadRequest,
                    $"{response}"));
                Assert.All(await keeping, response => Assert.Equal(HttpStatusCode.NoContent, response.StatusCode));
                await working;
                Assert.Equal(1, await db.CreatedBy(due).CountAsync(ct));
                Assert.False(await db.Transactions.AnyAsync(t => t.PayeeId == null, ct));
                Assert.False(await db.RecurringTransactions.AnyAsync(r => r.PayeeId == null, ct));
                await AssertNoneUnusedAsync(app, ct);
            }
        }
    }

    /// <summary>An Account with one transaction whose payee "Rwe" is to be renamed.</summary>
    private async Task<(DistributedApplication App, HttpClient Browser, Guid Account, Guid Payee)> SetUpAsync(CancellationToken ct)
    {
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        var account = await TransactionsApi.CreateAccountAsync(browser, ct);
        await PayeesApi.RecordAsync(browser, account, "Rwe", ct);
        return (app, browser, account, await PayeesApi.FindIdAsync(browser, "Rwe", ct));
    }

    private static async Task<string?> ReadNameAsync(HttpClient browser, Guid payee, CancellationToken ct)
    {
        using var response = await PayeesApi.GetPayeeAsync(browser, payee, ct);
        return (await response.Content.ReadFromJsonAsync<JsonElement>(ct)).GetProperty("name").GetString();
    }

    /// <summary>
    /// Checks how many mentions the payee has and that its rename changed none of them: PostgreSQL gives all rows that one
    /// database transaction has changed the same version.
    /// </summary>
    private static async Task AssertMentionsAsync(DistributedApplication app, Guid payee, int count, CancellationToken ct)
    {
        await using var db = await Database.OpenAsync(app, ct);
        var version = await db.Payees.Where(p => p.Id == payee).Select(p => p.Version).SingleAsync(ct);
        uint[] versions =
        [
            .. await db.Transactions.Where(t => t.PayeeId == payee).Select(t => t.Version).ToListAsync(ct),
            .. await db.RecurringTransactions.Where(r => r.PayeeId == payee).Select(r => r.Version).ToListAsync(ct),
        ];
        Assert.Equal(count, versions.Length);
        Assert.DoesNotContain(version, versions);
    }
}
