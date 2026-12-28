using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.Common.Workspaces;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Transactions;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Kontorfish.Api.IntegrationTests.Features.RecurringTransactions;

/// <summary>
/// The payees that recurring transactions name (ADR 0019), and those of the transactions they create. For the worker, see
/// <see cref="WorkerTests"/>, for overlapping requests <see cref="SimultaneousPayeeTests"/>.
/// </summary>
public sealed class RecurringPayeeTests(SharedApp sharedApp)
{
    [Fact]
    public async Task Setting_one_up_finds_its_payee_or_creates_it_at_once_and_never_makes_a_transfer()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
            var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);
            await PayeesApi.RecordAsync(browser, savings, "Landlord", ct);

            foreach (var (payee, firstDate) in new[]
            {
                ("LANDLORD", TransactionsApi.Today),
                ("savings", TransactionsApi.Today),
                (" Later ", TransactionsApi.Today.AddDays(1)),
                ("LATER", TransactionsApi.Today.AddDays(1)),
            })
            {
                await RecurringTransactionsApi.SetUpAsync(browser, account, RecurringTransactionsApi.Weekly(payee, firstDate), ct);
            }

            Assert.Equal(["Landlord", "savings"], await PayeesOfAsync(browser, account, ct));
            Assert.Single((await TransfersApi.ReadAsync(browser, savings, ct)).Transactions);
            Assert.Equal(["Landlord", "Later", "savings"], await PayeesApi.ListAsync(app, ct));
            Assert.Equal(
                ["Landlord", "Later", "Later", "savings"],
                (await RecurringTransactionsApi.ListAsync(browser, ct)).Select(r => r.GetProperty("payee").GetString()).Order(StringComparer.Ordinal));
        }
    }

    [Theory]
    [InlineData("BANK", "Bank")]
    [InlineData("Agency", "Agency", "Bank")]
    [InlineData(null, "Bank")]
    public async Task A_new_payee_for_all_is_found_or_created_and_the_old_one_deleted(string? payee, params string[] left)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (account, savings, rule, transfer) = await SetUpAsync(app, browser, ct);
            await PayeesApi.RecordAsync(browser, savings, "Bank", ct);
            var version = await TransfersApi.ReadVersionsAsync(browser, transfer, ct);

            using var saved = await RecurringTransactionsApi.PutAsync(
                browser, rule, RecurringTransactionsApi.Edit(account, payee, TransactionsApi.Today.AddDays(7)), ct);

            Assert.Equal(HttpStatusCode.NoContent, saved.StatusCode);
            var expected = payee == "BANK" ? "Bank" : payee;
            Assert.Equal([expected, expected, null], await PayeesOfAsync(browser, account, ct));
            Assert.Equal(version, await TransfersApi.ReadVersionsAsync(browser, transfer, ct));
            Assert.Equal(left, await PayeesApi.ListAsync(app, ct));
        }
    }

    [Theory]
    [InlineData(" LANDLORD ", "Landlord", "Landlord", "Bank")]
    [InlineData("BANK", "Bank", "Bank")]
    [InlineData("Agency", "Agency", "Agency", "Bank")]
    [InlineData(null, null, "Bank")]
    public async Task Changing_the_payee_before_the_first_due_day_also_finds_or_creates_it_and_deletes_the_old_one(
        string? payee, string? shown, params string[] left)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            await PayeesApi.RecordAsync(browser, account, "Bank", ct);
            var next = TransactionsApi.Today.AddDays(7);
            var rule = await RecurringTransactionsApi.SetUpAsync(browser, account, RecurringTransactionsApi.Weekly("Landlord", next), ct);

            using var saved = await RecurringTransactionsApi.PutAsync(browser, rule, EditWithoutChoice(account, payee, next), ct);

            Assert.Equal(HttpStatusCode.NoContent, saved.StatusCode);
            Assert.Equal(shown, (await RecurringTransactionsApi.ReadAsync(browser, rule, ct)).GetProperty("payee").GetString());
            Assert.Equal(left.Order(StringComparer.Ordinal), await PayeesApi.ListAsync(app, ct));
        }
    }

    [Fact]
    public async Task Another_spelling_of_the_same_payee_is_no_change_that_needs_a_choice()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var rule = await RecurringTransactionsApi.SetUpAsync(
                browser, account, RecurringTransactionsApi.Weekly("Ökoladen", TransactionsApi.Today), ct);

            using var saved = await RecurringTransactionsApi.PutAsync(
                browser, rule, EditWithoutChoice(account, "ÖKOLADEN", TransactionsApi.Today.AddDays(7)), ct);

            Assert.Equal(HttpStatusCode.NoContent, saved.StatusCode);
            Assert.Equal(["Ökoladen"], await PayeesApi.ListAsync(app, ct));
        }
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task A_payee_stays_until_neither_a_transaction_nor_a_recurring_one_names_it(bool ended)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var rule = await RecurringTransactionsApi.SetUpAsync(
                browser, account, RecurringTransactionsApi.Weekly("Landlord", TransactionsApi.Today.AddDays(7)), ct);
            if (ended)
            {
                await using var db = await Database.OpenAsync(app, ct);
                await db.RecurringTransactions.ExecuteUpdateAsync(update => update.SetProperty(r => r.EndDate, TransactionsApi.Today), ct);
            }

            // Editing and deleting are the two ways to remove a transaction's mention.
            var edited = await PayeesApi.RecordAsync(browser, account, "Landlord", ct);
            await PayeesApi.SetAsync(browser, edited, account, null, ct);
            await DeleteTransactionAsync(await PayeesApi.RecordAsync(browser, account, "Landlord", ct));
            Assert.Equal(["Landlord"], await PayeesApi.ListAsync(app, ct));

            var last = await PayeesApi.RecordAsync(browser, account, "Landlord", ct);
            using var deleted = await RecurringTransactionsApi.DeleteAsync(browser, rule, ct);
            Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
            Assert.Equal("Landlord", await PayeesApi.ReadAsync(browser, last, ct));

            await DeleteTransactionAsync(last);
            Assert.Empty(await PayeesApi.ListAsync(app, ct));
        }

        async Task DeleteTransactionAsync(Guid id)
        {
            using var response = await TransactionsApi.DeleteAsync(browser, id, ct);
            Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        }
    }

    [Fact]
    public async Task Deleting_the_last_one_that_names_a_payee_deletes_it_unless_the_deletion_is_rejected()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var weekly = RecurringTransactionsApi.Weekly("Landlord", TransactionsApi.Today.AddDays(7));
            var first = await RecurringTransactionsApi.SetUpAsync(browser, account, weekly, ct);
            var last = await RecurringTransactionsApi.SetUpAsync(browser, account, weekly, ct);

            using var deleted = await RecurringTransactionsApi.DeleteAsync(browser, first, ct);
            var version = await RecurringTransactionsApi.ReadVersionAsync(browser, last, ct);
            using var rejected = await RecurringTransactionsApi.DeleteAsync(browser, last, ct, version + 1);
            Assert.Equal([HttpStatusCode.NoContent, HttpStatusCode.Conflict], [deleted.StatusCode, rejected.StatusCode]);
            Assert.Equal(["Landlord"], await PayeesApi.ListAsync(app, ct));

            using var deletedLast = await RecurringTransactionsApi.DeleteAsync(browser, last, ct);
            Assert.Equal(HttpStatusCode.NoContent, deletedLast.StatusCode);
            Assert.Empty(await PayeesApi.ListAsync(app, ct));
        }
    }

    [Fact]
    public async Task The_database_refuses_a_payee_of_another_Workspace()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            await RecurringTransactionsApi.SetUpAsync(
                browser, account, RecurringTransactionsApi.Weekly("Landlord", TransactionsApi.Today.AddDays(7)), ct);
            var workspace = await PayeesApi.WorkspaceOfAsync(app, account, ct);
            await using var db = await Database.OpenAsync(app, ct);
            var business = new Workspace();
            db.Add(business);
            await db.SaveChangesAsync(ct);
            var othersPayee = new Payee { WorkspaceId = business.Id, Name = "Landlord" };
            db.Add(othersPayee);
            await db.SaveChangesAsync(ct);

            await AssertRefusedAsync("FK_RecurringTransactions_Accounts_AccountId_PayeeWorkspaceId", business.Id);
            await AssertRefusedAsync("FK_RecurringTransactions_Payees_PayeeId_PayeeWorkspaceId", workspace);
            await AssertRefusedAsync("CK_RecurringTransactions_Payee", null);

            async Task AssertRefusedAsync(string constraint, Guid? payeeWorkspaceId)
            {
                var refused = await Assert.ThrowsAsync<PostgresException>(() => db.RecurringTransactions.ExecuteUpdateAsync(
                    update => update.SetProperty(r => r.PayeeId, othersPayee.Id).SetProperty(r => r.PayeeWorkspaceId, payeeWorkspaceId), ct));
                Assert.Equal(constraint, refused.ConstraintName);
            }
        }
    }

    [Fact]
    public async Task A_new_payee_needs_no_choice_if_there_are_only_transfers()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (account, _, rule, transfer) = await SetUpAsync(app, browser, ct);
            foreach (var id in (await TransfersApi.ReadAsync(browser, account, ct)).Transactions.Where(id => id != transfer))
            {
                using var deleted = await TransactionsApi.DeleteAsync(browser, id, ct);
                Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
            }

            using var saved = await RecurringTransactionsApi.PutAsync(
                browser, rule, EditWithoutChoice(account, "Bank", TransactionsApi.Today.AddDays(7)), ct);

            Assert.Equal(HttpStatusCode.NoContent, saved.StatusCode);
            Assert.Equal([null], await PayeesOfAsync(browser, account, ct));
            Assert.Equal(["Bank"], await PayeesApi.ListAsync(app, ct));
        }
    }

    [Fact]
    public async Task A_change_for_the_future_leaves_the_payees_of_what_was_created_and_was_due()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (account, _, rule, _) = await SetUpAsync(app, browser, ct);

            using var saved = await RecurringTransactionsApi.PutAsync(
                browser, rule, RecurringTransactionsApi.Edit(account, "Bank", TransactionsApi.Today.AddDays(7), applyTo: "future"), ct);

            Assert.Equal(HttpStatusCode.NoContent, saved.StatusCode);
            Assert.Equal(["Landlord", "Landlord", null], await PayeesOfAsync(browser, account, ct));
            Assert.Equal(["Bank", "Landlord"], await PayeesApi.ListAsync(app, ct));
        }
    }

    [Fact]
    public async Task An_edit_that_is_rejected_after_creating_what_was_due_leaves_the_payees_as_they_were()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var (rule, version) = await SetUpDueAsync(app, browser, account, "Landlord", ct);

            using var rejected = await RecurringTransactionsApi.PutAsync(
                browser, rule, RecurringTransactionsApi.Edit(account, new string('a', 101), TransactionsApi.Today), ct, version);

            // The worker may have come first.
            Assert.True(rejected.StatusCode is HttpStatusCode.BadRequest or HttpStatusCode.Conflict, $"{rejected}");
            Assert.Equal(["Landlord"], await PayeesApi.ListAsync(app, ct));
        }
    }

    [Fact]
    public async Task Changing_all_locks_the_transactions_before_the_payees_as_an_edit_of_one_does()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var rule = await RecurringTransactionsApi.SetUpAsync(browser, account, RecurringTransactionsApi.Weekly("Landlord", TransactionsApi.Today), ct);
            var created = Assert.Single((await TransfersApi.ReadAsync(browser, account, ct)).Transactions);
            var workspace = await PayeesApi.WorkspaceOfAsync(app, account, ct);
            await using var other = await Database.OpenAsync(app, ct);

            // What an edit does: the transaction first, then the payees.
            await using var db = await Database.OpenAsync(app, ct);
            await using var editing = await db.Database.BeginTransactionAsync(ct);
            await db.LockSidesAsync(created, ct);
            // Due, so that the change also needs the old payee.
            await other.RecurringTransactions.Where(r => r.Id == rule)
                .ExecuteUpdateAsync(update => update.SetProperty(r => r.NextDate, TransactionsApi.Today), ct);
            var changing = RecurringTransactionsApi.PutAsync(browser, rule, RecurringTransactionsApi.Edit(account, "Bank", TransactionsApi.Today.AddDays(7)), ct);
            await Task.Delay(TimeSpan.FromMilliseconds(500), ct);
            Assert.False(changing.IsCompleted);
            await db.Database.ExecuteSqlAsync($"""SELECT 1 FROM "Workspaces" WHERE "Id" = {workspace} FOR NO KEY UPDATE NOWAIT""", ct);
            await editing.CommitAsync(ct);

            using var changed = await changing;
            Assert.True(changed.StatusCode is HttpStatusCode.NoContent or HttpStatusCode.Conflict, $"{changed}");
        }
    }

    /// <summary>A rule with the payee "Landlord" that has created three transactions, the last of which is now a transfer.</summary>
    private static async Task<(Guid Account, Guid Savings, Guid Rule, Guid Transfer)> SetUpAsync(
        DistributedApplication app, HttpClient browser, CancellationToken ct)
    {
        var account = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
        var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);
        var rule = await RecurringTransactionsApi.SetUpAsync(
            browser, account, RecurringTransactionsApi.Weekly("Landlord", TransactionsApi.Today.AddDays(7)), ct);
        await using (var db = await Database.OpenAsync(app, ct))
        await using (var creating = await db.Database.BeginTransactionAsync(ct))
        {
            var recurring = await db.LockRecurringTransactionAsync(rule, ct);
            recurring!.NextDate = TransactionsApi.Today.AddDays(-14);
            await db.CreateDueAsync(recurring, DateTimeOffset.UtcNow, ct);
            await db.SaveChangesAsync(ct);
            await creating.CommitAsync(ct);
        }

        var transfer = (await TransfersApi.ReadAsync(browser, account, ct)).Transactions[^1];
        using var turned = await TransactionsApi.PutAsync(
            browser,
            transfer,
            new
            {
                accountId = account,
                otherAccountId = savings,
                amount = -5_000,
                date = TransactionsApi.Today.AddDays(-14),
                title = "Rent",
                timeZone = "UTC",
            },
            ct);
        Assert.Equal(HttpStatusCode.NoContent, turned.StatusCode);
        return (account, savings, rule, transfer);
    }

    /// <summary>A rule that is due today and hasn't created anything yet, and its version.</summary>
    private static async Task<(Guid Rule, uint Version)> SetUpDueAsync(
        DistributedApplication app, HttpClient browser, Guid account, string payee, CancellationToken ct)
    {
        var rule = await RecurringTransactionsApi.SetUpAsync(browser, account, RecurringTransactionsApi.Weekly(payee, TransactionsApi.Today.AddDays(7)), ct);
        await using var db = await Database.OpenAsync(app, ct);
        await db.RecurringTransactions.Where(r => r.Id == rule)
            .ExecuteUpdateAsync(update => update.SetProperty(r => r.NextDate, TransactionsApi.Today), ct);
        return (rule, await RecurringTransactionsApi.ReadVersionAsync(browser, rule, ct));
    }

    /// <summary>An edit by a User who hasn't been asked which transactions a change applies to.</summary>
    private static object EditWithoutChoice(Guid account, string? payee, DateOnly nextDate) => new
    {
        accountId = account,
        amount = -5_000,
        title = "Rent",
        payee,
        intervalCount = 1,
        intervalUnit = "weeks",
        nextDate,
    };

    /// <summary>The payees of the Account's transactions, in the order of the list.</summary>
    private static async Task<IEnumerable<string?>> PayeesOfAsync(HttpClient browser, Guid account, CancellationToken ct) =>
        (await TransactionsApi.ReadAsync(browser, account, ct)).Transactions
            .Select(transaction => transaction.GetProperty("payee").GetString())
            .OrderBy(payee => payee is null)
            .ThenBy(payee => payee, StringComparer.Ordinal);
}
