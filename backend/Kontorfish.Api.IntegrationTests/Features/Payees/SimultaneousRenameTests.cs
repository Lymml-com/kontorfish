using System.Text.Json;
using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.RecurringTransactions;
using Kontorfish.Api.IntegrationTests.Features.Transactions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace Kontorfish.Api.IntegrationTests.Features.Payees;

/// <summary>
/// Requests that overlap with renaming a payee. A test holds a row that the first request needs next, so that it stops with
/// its other locks taken, until the second one waits, too.
/// </summary>
public sealed class SimultaneousRenameTests(SharedApp sharedApp)
{
    private static DateOnly NextWeek => TransactionsApi.Today.AddDays(7);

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

    /// <summary>The second one is an edit that has locked its transaction or recurring transaction and needs the payees next.</summary>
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
            // Keeping the payee of a recurring transaction needs no lock on the payees, so hold the row itself for that.
            await using var holding = recurring && before == after
                ? await holder.Database.BeginTransactionAsync(ct)
                : await HoldPayeesAsync(holder, app, account, ct);
            if (recurring && before == after)
            {
                await holder.LockRecurringTransactionAsync(edited, ct);
            }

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
    public async Task An_edit_or_deletion_during_a_rename_is_outdated(bool deletes, bool recurring)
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
                : EditAsync(browser, account, mention, "Rwe", recurring, ct);
            await holder.UntilWaitingAsync(ct, renaming, changing);
            await holding.CommitAsync(ct);

            Assert.Equal([HttpStatusCode.NoContent, HttpStatusCode.Conflict], await StatusesAsync(renaming, changing));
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
    public async Task What_the_worker_creates_first_gets_the_new_name_too()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser, account, payee) = await SetUpAsync(ct);
        using (browser)
        {
            var rule = await IdOfAsync(NameAsync(browser, account, "Rwe", true, ct), ct);
            await using var worker = await Database.OpenAsync(app, ct);
            await using var creating = await worker.Database.BeginTransactionAsync(ct);
            await CreateDueTodayAsync(worker, rule, ct);
            var renaming = PayeesApi.RenameAsync(browser, payee, "Rewe", ct);
            await worker.UntilWaitingAsync(ct, renaming);
            await creating.CommitAsync(ct);

            Assert.Equal([HttpStatusCode.NoContent], await StatusesAsync(renaming));
            Assert.Equal(["Rewe"], await PayeesApi.ListAsync(app, ct));
            await AssertMentionsAsync(app, payee, 3, ct);
        }
    }

    [Fact]
    public async Task What_the_worker_creates_during_a_rename_is_created_once_with_the_new_name()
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
            await using var creating = await worker.Database.BeginTransactionAsync(ct);
            var due = CreateDueTodayAsync(worker, rule, ct);
            await holder.UntilWaitingAsync(ct, renaming, due);
            await holding.CommitAsync(ct);
            await due;
            await creating.CommitAsync(ct);

            Assert.Equal([HttpStatusCode.NoContent], await StatusesAsync(renaming));
            var created = Assert.Single(
                (await TransactionsApi.ReadAsync(browser, account, ct)).Transactions,
                transaction => transaction.GetProperty("title").GetString() == "Rent");
            Assert.Equal("Rewe", created.GetProperty("payee").GetString());
            Assert.Equal(["Rewe"], await PayeesApi.ListAsync(app, ct));
        }
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task A_mention_that_is_added_and_in_use_again_while_the_rename_waits_does_not_block_it(bool recurring)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser, account, payee) = await SetUpAsync(ct);
        using (browser)
        {
            // The rename has already looked for mentions when it waits for this one.
            var known = await PayeesApi.RecordAsync(browser, account, "Rwe", ct);
            await using var holder = await Database.OpenAsync(app, ct);
            await using var holding = await holder.Database.BeginTransactionAsync(ct);
            await holder.LockSidesAsync(known, ct);
            var renaming = PayeesApi.RenameAsync(browser, payee, "Rewe", ct);
            await holder.UntilWaitingAsync(ct, renaming);
            var late = await IdOfAsync(NameAsync(browser, account, "Rwe", recurring, ct), ct);

            // What an edit or the worker does: it locks what it changes, and an edit then needs the payees.
            await using var user = await Database.OpenAsync(app, ct);
            await using var changing = await user.Database.BeginTransactionAsync(ct);
            if (recurring)
            {
                await CreateDueTodayAsync(user, late, ct);
            }
            else
            {
                await user.LockSidesAsync(late, ct);
            }

            await holding.CommitAsync(ct);
            await user.UntilWaitingAsync(ct, renaming);
            await user.LockPayeesOfAccountAsync(account, ct);
            await changing.CommitAsync(ct);

            Assert.Equal([HttpStatusCode.NoContent], await StatusesAsync(renaming));
            Assert.Equal(["Rewe"], await PayeesApi.ListAsync(app, ct));
            await AssertMentionsAsync(app, payee, recurring ? 4 : 3, ct);
        }
    }

    [Fact]
    public async Task Deleting_a_recurring_transaction_whose_transactions_name_the_payee_does_not_block_the_rename()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser, account, payee) = await SetUpAsync(ct);
        using (browser)
        {
            var rule = await IdOfAsync(NameAsync(browser, account, "Landlord", true, ct), ct);
            await using var holder = await Database.OpenAsync(app, ct);
            await using (var creating = await holder.Database.BeginTransactionAsync(ct))
            {
                await CreateDueAsync(holder, rule, TransactionsApi.Today.AddDays(-14), ct);
                await creating.CommitAsync(ct);
            }

            holder.ChangeTracker.Clear();
            Guid[] created = [.. (await holder.CreatedBy(rule).Select(t => t.Id).ToListAsync(ct)).Order()];
            Assert.Equal(3, created.Length);
            // The rename locks them by ID. The database would unlink them in the order in which they were last saved.
            foreach (var id in created.Reverse())
            {
                await PayeesApi.SetAsync(browser, id, account, "Rwe", ct);
            }

            await using var holding = await holder.Database.BeginTransactionAsync(ct);
            await holder.LockSidesAsync(created[1], ct);
            var renaming = PayeesApi.RenameAsync(browser, payee, "Rewe", ct);
            await holder.UntilWaitingAsync(ct, renaming);
            var deleting = RecurringTransactionsApi.DeleteAsync(browser, rule, ct);
            await holder.UntilWaitingAsync(ct, renaming, deleting);
            await holding.CommitAsync(ct);

            Assert.Equal([HttpStatusCode.NoContent, HttpStatusCode.NoContent], await StatusesAsync(renaming, deleting));
            Assert.Equal(["Rewe"], await PayeesApi.ListAsync(app, ct));
            Assert.All(
                (await TransactionsApi.ReadAsync(browser, account, ct)).Transactions,
                transaction => Assert.Equal("Rewe", transaction.GetProperty("payee").GetString()));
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
                var (now, new1, new2) = ((await ReadNameAsync(browser, payee, ct))!, $"A{round}", $"B{round}");
                var edited = await PayeesApi.RecordAsync(browser, account, now, ct);
                var deleted = await PayeesApi.RecordAsync(browser, account, now, ct);
                var weekly = RecurringTransactionsApi.Weekly(now, next);
                var due = await RecurringTransactionsApi.SetUpAsync(browser, account, weekly, ct);
                var editedRule = await RecurringTransactionsApi.SetUpAsync(browser, account, weekly, ct);
                var deletedRule = await RecurringTransactionsApi.SetUpAsync(browser, account, weekly, ct);
                await db.RecurringTransactions.Where(r => r.Id == due)
                    .ExecuteUpdateAsync(update => update.SetProperty(r => r.NextDate, TransactionsApi.Today), ct);

                var working = RecurringTransactionsApi.CreateDueAsync(app, due, ct);
                var changing = Task.WhenAll(
                    TransactionsApi.PutAsync(browser, edited, PayeesApi.Expense(account, new1), ct),
                    TransactionsApi.DeleteAsync(browser, deleted, ct),
                    RecurringTransactionsApi.PutAsync(browser, editedRule, RecurringTransactionsApi.Edit(account, "Edeka", next), ct),
                    RecurringTransactionsApi.DeleteAsync(browser, deletedRule, ct),
                    PayeesApi.RenameAsync(browser, payee, new1, ct),
                    PayeesApi.RenameAsync(browser, payee, new2, ct),
                    PayeesApi.RenameAsync(browser, other, new2, ct));
                var naming = Task.WhenAll(
                    NameAsync(browser, account, now, false, ct),
                    NameAsync(browser, account, new1, false, ct),
                    NameAsync(browser, account, now, true, ct),
                    NameAsync(browser, account, new2, true, ct));

                Assert.All(await naming, response => Assert.Equal(HttpStatusCode.Created, response.StatusCode));
                // Outdated or taken, depending on which one came first.
                Assert.All(await changing, response => Assert.True(
                    response.StatusCode is HttpStatusCode.NoContent or HttpStatusCode.Conflict or HttpStatusCode.BadRequest,
                    $"{response}"));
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

    /// <summary>Stops everyone who adds or removes a mention, or renames a payee, when they need the lock on the payees.</summary>
    private static async Task<IDbContextTransaction> HoldPayeesAsync(
        KontorfishDbContext holder, DistributedApplication app, Guid account, CancellationToken ct)
    {
        var workspace = await PayeesApi.WorkspaceOfAsync(app, account, ct);
        var holding = await holder.Database.BeginTransactionAsync(ct);
        await holder.LockPayeesAsync([workspace], ct);
        return holding;
    }

    /// <summary>Stops a rename when it has taken all its locks and saves the name.</summary>
    private static async Task<IDbContextTransaction> HoldPayeeAsync(KontorfishDbContext holder, Guid payee, CancellationToken ct)
    {
        var holding = await holder.Database.BeginTransactionAsync(ct);
        await holder.Database.ExecuteSqlAsync($"""SELECT 1 FROM "Payees" WHERE "Id" = {payee} FOR UPDATE""", ct);
        return holding;
    }

    /// <summary>Enters a transaction or a recurring transaction with this payee.</summary>
    private static Task<HttpResponseMessage> NameAsync(
        HttpClient browser, Guid account, string? payee, bool recurring, CancellationToken ct) => recurring
        ? RecurringTransactionsApi.PostAsync(browser, account, RecurringTransactionsApi.Weekly(payee, NextWeek), ct)
        : TransactionsApi.PostAsync(browser, account, PayeesApi.Expense(account, payee), ct);

    private static Task<HttpResponseMessage> EditAsync(
        HttpClient browser, Guid account, Guid id, string? payee, bool recurring, CancellationToken ct) => recurring
        ? RecurringTransactionsApi.PutAsync(browser, id, RecurringTransactionsApi.Edit(account, payee, NextWeek), ct)
        : TransactionsApi.PutAsync(browser, id, PayeesApi.Expense(account, payee), ct);

    private static Task<HttpResponseMessage> DeleteAsync(HttpClient browser, Guid id, bool recurring, CancellationToken ct) =>
        recurring ? RecurringTransactionsApi.DeleteAsync(browser, id, ct) : TransactionsApi.DeleteAsync(browser, id, ct);

    /// <summary>What the worker does with a rule that is due today, without committing.</summary>
    private static Task CreateDueTodayAsync(KontorfishDbContext db, Guid rule, CancellationToken ct) =>
        CreateDueAsync(db, rule, TransactionsApi.Today, ct);

    private static async Task CreateDueAsync(KontorfishDbContext db, Guid rule, DateOnly from, CancellationToken ct)
    {
        var recurring = await db.LockRecurringTransactionAsync(rule, ct);
        recurring!.NextDate = from;
        await db.CreateDueAsync(recurring, DateTimeOffset.UtcNow, ct);
        await db.SaveChangesAsync(ct);
    }

    private static async Task<Guid> IdOfAsync(Task<HttpResponseMessage> creating, CancellationToken ct)
    {
        using var response = await creating;
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<JsonElement>(ct)).GetProperty("id").GetGuid();
    }

    private static async Task<string?> ReadNameAsync(HttpClient browser, Guid payee, CancellationToken ct)
    {
        using var response = await PayeesApi.GetPayeeAsync(browser, payee, ct);
        return (await response.Content.ReadFromJsonAsync<JsonElement>(ct)).GetProperty("name").GetString();
    }

    private static async Task<IEnumerable<HttpStatusCode>> StatusesAsync(params Task<HttpResponseMessage>[] requests) =>
        (await Task.WhenAll(requests)).Select(response => response.StatusCode);

    /// <summary>
    /// Checks how many mentions the payee has and that its rename counted as a change to every one: PostgreSQL gives all rows
    /// that one database transaction has changed the same version.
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
        Assert.Equal(Enumerable.Repeat(version, count), versions);
    }

    private static async Task AssertNoneUnusedAsync(DistributedApplication app, CancellationToken ct)
    {
        await using var db = await Database.OpenAsync(app, ct);
        Assert.False(await db.Payees.AnyAsync(
            payee => !db.Transactions.Any(t => t.PayeeId == payee.Id) && !db.RecurringTransactions.Any(r => r.PayeeId == payee.Id), ct));
    }
}
