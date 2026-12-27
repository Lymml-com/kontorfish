using System.Text.Json;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Authentication;
using Kontorfish.Api.IntegrationTests.Features.Transactions;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.IntegrationTests.Features.RecurringTransactions;

public sealed class EditRecurringTransactionTests(SharedApp sharedApp)
{
    /// <summary>What the tests send, with the fields of the API.</summary>
    private sealed record Edit(
        Guid AccountId,
        long? Amount,
        string? Title,
        int? IntervalCount,
        string? IntervalUnit,
        DateOnly? NextDate,
        DateOnly? EndDate = null,
        string? Payee = null,
        string? Description = null,
        string? ApplyTo = null);

    [Fact]
    public async Task Everything_can_change_and_created_transactions_stay_as_they_are()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var other = await TransactionsApi.CreateAccountAsync(browser, ct, name: "Other");
            var today = TransactionsApi.Today;
            var id = await SetUpRentAsync(browser, account, today, ct);
            var created = Assert.Single((await TransactionsApi.ReadAsync(browser, account, ct)).Transactions).GetRawText();

            await SaveAsync(
                browser,
                id,
                new(other, 5_000, " Salary ", 3, "months", today.AddDays(2), today.AddYears(1), " Employer ", "Net\npay", "future"),
                ct);

            var edited = await RecurringTransactionsApi.ReadAsync(browser, id, ct);
            Assert.Equal(id, edited.GetProperty("id").GetGuid());
            Assert.Equal(other, edited.GetProperty("account").GetProperty("id").GetGuid());
            Assert.Equal("Other", edited.GetProperty("account").GetProperty("name").GetString());
            Assert.Equal("EUR", edited.GetProperty("account").GetProperty("currency").GetString());
            Assert.Equal(5_000, edited.GetProperty("amount").GetInt64());
            Assert.Equal("Salary", edited.GetProperty("title").GetString());
            Assert.Equal("Employer", edited.GetProperty("payee").GetString());
            Assert.Equal("Net\npay", edited.GetProperty("description").GetString());
            Assert.Equal(3, edited.GetProperty("intervalCount").GetInt32());
            Assert.Equal("months", edited.GetProperty("intervalUnit").GetString());
            Assert.Equal($"{today.AddDays(2):yyyy-MM-dd}", edited.GetProperty("nextDate").GetString());
            Assert.Equal($"{today.AddYears(1):yyyy-MM-dd}", edited.GetProperty("endDate").GetString());

            Assert.Equal(created, Assert.Single((await TransactionsApi.ReadAsync(browser, account, ct)).Transactions).GetRawText());
            Assert.Empty((await TransactionsApi.ReadAsync(browser, other, ct)).Transactions);
            await using var db = await Database.OpenAsync(app, ct);
            var stored = await db.RecurringTransactions.SingleAsync(ct);
            Assert.Equal((today.AddDays(2).Day, "Etc/UTC"), (stored.OriginalDay, stored.TimeZone));
        }
    }

    [Fact]
    public async Task One_that_has_ended_continues_today_without_filling_the_gap()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var today = TransactionsApi.Today;
            var id = await SetUpRentAsync(browser, account, today.AddDays(7), ct);
            var ended = new Edit(account, -120_000, "Rent", 1, "weeks", today.AddDays(7), today.AddDays(6));
            await SaveAsync(browser, id, ended, ct);
            Assert.True(Assert.Single(await RecurringTransactionsApi.ListAsync(browser, ct)).GetProperty("isEnded").GetBoolean());

            // It ended a while ago.
            await using (var db = await Database.OpenAsync(app, ct))
            {
                await db.RecurringTransactions.ExecuteUpdateAsync(
                    update => update
                        .SetProperty(recurring => recurring.EndDate, today.AddDays(-22))
                        .SetProperty(recurring => recurring.NextDate, today.AddDays(-21)),
                    ct);
            }

            var continued = ended with { NextDate = today.AddDays(-21), EndDate = null };
            await AssertRejectedAsync(
                browser, id, continued, [$$"""#/nextDate nextDate.beforeToday {"min":"{{today:yyyy-MM-dd}}"}"""], ct);
            Assert.Empty((await TransactionsApi.ReadAsync(browser, account, ct)).Transactions);

            await SaveAsync(browser, id, continued with { NextDate = today }, ct);

            var created = Assert.Single((await TransactionsApi.ReadAsync(browser, account, ct)).Transactions);
            Assert.Equal($"{today:yyyy-MM-dd}", created.GetProperty("date").GetString());
            var listed = Assert.Single(await RecurringTransactionsApi.ListAsync(browser, ct));
            Assert.False(listed.GetProperty("isEnded").GetBoolean());
            Assert.Equal($"{today.AddDays(7):yyyy-MM-dd}", listed.GetProperty("nextDate").GetString());

            // Today has been handled, even after its transaction is deleted.
            using var deleted = await TransactionsApi.DeleteAsync(browser, created.GetProperty("id").GetGuid(), ct);
            await AssertRejectedAsync(
                browser,
                id,
                continued with { NextDate = today },
                [$$"""#/nextDate nextDate.alreadyHandled {"last":"{{today:yyyy-MM-dd}}"}"""],
                ct);
        }
    }

    [Fact]
    public async Task A_change_without_the_choice_it_needs_saves_nothing_and_says_how_many_transactions_exist()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var today = TransactionsApi.Today;
            var id = await SetUpRentAsync(browser, account, today.AddDays(7), ct);
            await MoveNextDateAsync(app, id, today.AddDays(-7), null, ct);
            var edit = new Edit(account, -130_000, "Rent", 2, "weeks", today.AddDays(14), today.AddYears(1));

            await AssertRejectedAsync(browser, id, edit, ["""#/applyTo applyTo.missing {"count":2}"""], ct);

            var rent = await RecurringTransactionsApi.ReadAsync(browser, id, ct);
            Assert.Equal(-120_000, rent.GetProperty("amount").GetInt64());
            Assert.Equal(1, rent.GetProperty("intervalCount").GetInt32());
            Assert.Equal(JsonValueKind.Null, rent.GetProperty("endDate").ValueKind);

            // What is wrong with the input comes first.
            await AssertRejectedAsync(browser, id, edit with { Title = "" }, ["#/title title.missing {}"], ct);
            // The amount, title, payee and description are the same.
            await SaveAsync(browser, id, edit with { Amount = -120_000 }, ct);
            Assert.Equal(
                [(-120_000, $"{today:yyyy-MM-dd}"), (-120_000, $"{today.AddDays(-7):yyyy-MM-dd}")],
                Created(await TransactionsApi.ReadAsync(browser, account, ct)));

            using var unknown = await RecurringTransactionsApi.PutAsync(browser, id, edit with { ApplyTo = "some" }, ct);
            Assert.Equal(HttpStatusCode.BadRequest, unknown.StatusCode);
        }
    }

    [Fact]
    public async Task All_sets_only_the_changed_fields_on_every_created_transaction()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var other = await TransactionsApi.CreateAccountAsync(browser, ct, name: "Other");
            var today = TransactionsApi.Today;
            var id = await SetUpRentAsync(browser, account, today, ct);
            var corrected = Assert.Single((await TransactionsApi.ReadAsync(browser, account, ct)).Transactions)
                .GetProperty("id").GetGuid();
            using var moved = await TransactionsApi.PutAsync(
                browser,
                corrected,
                new { accountId = other, amount = -1, date = today.AddDays(-3), title = "Corrected", payee = "By hand", timeZone = "UTC" },
                ct);
            Assert.Equal(HttpStatusCode.NoContent, moved.StatusCode);
            await SetUpRentAsync(browser, account, today, ct);
            await TransactionsApi.RecordAsync(browser, account, "Rent", -120_000, today, ct);
            // Three dates that the worker or else the edit creates first.
            await MoveNextDateAsync(app, id, today.AddDays(-14), today.AddDays(-15), ct);

            await SaveAsync(
                browser,
                id,
                new(other, -130_000, "Rent", 1, "months", today.AddDays(20), null, null, "Flat 3", "all"),
                ct);

            var onOther = Assert.Single((await TransactionsApi.ReadAsync(browser, other, ct)).Transactions);
            Assert.Equal(corrected, onOther.GetProperty("id").GetGuid());
            Assert.Equal(-130_000, onOther.GetProperty("amount").GetInt64());
            Assert.Equal($"{today.AddDays(-3):yyyy-MM-dd}", onOther.GetProperty("date").GetString());
            var read = await TransactionsApi.ReadTransactionAsync(browser, corrected, ct);
            Assert.Equal("Corrected", read.GetProperty("title").GetString());
            Assert.Equal("By hand", read.GetProperty("payee").GetString());
            Assert.Equal("Flat 3", read.GetProperty("description").GetString());

            // The other rule's transaction and the one entered by hand stay as they are.
            Assert.Equal(
                [
                    (-130_000, $"{today:yyyy-MM-dd}"),
                    (-120_000, $"{today:yyyy-MM-dd}"),
                    (-120_000, $"{today:yyyy-MM-dd}"),
                    (-130_000, $"{today.AddDays(-7):yyyy-MM-dd}"),
                    (-130_000, $"{today.AddDays(-14):yyyy-MM-dd}"),
                ],
                Created(await TransactionsApi.ReadAsync(browser, account, ct))
                    .OrderByDescending(created => created.Date).ThenBy(created => created.Amount));
        }
    }

    [Fact]
    public async Task All_sets_and_removes_texts_and_the_recurring_transaction_changes_with_them_or_not_at_all()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var next = TransactionsApi.Today.AddDays(7);
            var id = await SetUpRentAsync(browser, account, TransactionsApi.Today, ct);
            var created = Assert.Single((await TransactionsApi.ReadAsync(browser, account, ct)).Transactions)
                .GetProperty("id").GetGuid();
            var edit = new Edit(account, -120_000, "Flat", 1, "weeks", next, null, "Landlord", "Flat 3", "all");
            await SaveAsync(browser, id, edit, ct);
            var transaction = await TransactionsApi.ReadTransactionAsync(browser, created, ct);
            Assert.Equal("Flat", transaction.GetProperty("title").GetString());
            Assert.Equal("Landlord", transaction.GetProperty("payee").GetString());

            // The database refuses the last step, saving the recurring transaction.
            await using var db = await Database.OpenAsync(app, ct);
            await db.Database.ExecuteSqlAsync(
                $"""ALTER TABLE "RecurringTransactions" ADD CONSTRAINT "Refused" CHECK ("Title" <> 'Refused')""", ct);
            try
            {
                using var refused = await RecurringTransactionsApi.PutAsync(browser, id, edit with { Title = "Refused" }, ct);
                Assert.Equal(HttpStatusCode.InternalServerError, refused.StatusCode);
            }
            finally
            {
                await db.Database.ExecuteSqlAsync($"""ALTER TABLE "RecurringTransactions" DROP CONSTRAINT "Refused" """, ct);
            }

            Assert.Equal(
                "Flat", (await TransactionsApi.ReadTransactionAsync(browser, created, ct)).GetProperty("title").GetString());

            await SaveAsync(browser, id, edit with { Payee = null, Description = null }, ct);
            transaction = await TransactionsApi.ReadTransactionAsync(browser, created, ct);
            Assert.Equal(JsonValueKind.Null, transaction.GetProperty("payee").ValueKind);
            Assert.Equal(JsonValueKind.Null, transaction.GetProperty("description").ValueKind);
        }
    }

    [Fact]
    public async Task Everything_that_is_wrong_is_reported_at_once_and_nothing_is_saved()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var today = TransactionsApi.Today;
            var id = await SetUpRentAsync(browser, account, today.AddDays(7), ct);
            var before = (await RecurringTransactionsApi.ReadAsync(browser, id, ct)).GetRawText();

            await AssertRejectedAsync(
                browser,
                id,
                new(Guid.NewGuid(), null, null, null, null, null),
                [
                    "#/accountId account.unknown {}",
                    "#/amount amount.missing {}",
                    "#/title title.missing {}",
                    "#/intervalCount intervalCount.missing {}",
                    "#/intervalUnit intervalUnit.missing {}",
                    "#/nextDate nextDate.missing {}",
                ],
                ct);
            await AssertRejectedAsync(
                browser,
                id,
                new(account, 1, "Too late", 1, "weeks", today.AddYears(10).AddDays(1)),
                [$$"""#/nextDate nextDate.tooLate {"max":"{{today.AddYears(10):yyyy-MM-dd}}"}"""],
                ct);
            Assert.Equal(before, (await RecurringTransactionsApi.ReadAsync(browser, id, ct)).GetRawText());
        }
    }

    [Fact]
    public async Task One_in_another_Users_Workspace_is_as_unknown_as_one_that_does_not_exist()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, admin) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        var (other, _) = await OtherUser.SignInAsync(app, ct);
        using (admin)
        using (other)
        {
            var next = TransactionsApi.Today.AddDays(7);
            var own = await TransactionsApi.CreateAccountAsync(admin, ct);
            var ownRent = await SetUpRentAsync(admin, own, next, ct);
            var others = await TransactionsApi.CreateAccountAsync(other, ct);
            var othersRent = await SetUpRentAsync(other, others, next, ct);

            foreach (var id in (Guid[])[othersRent, Guid.NewGuid()])
            {
                // Invalid input gets no other answer, so that nobody learns what exists.
                foreach (var edit in (Edit[])[new(own, -1, "Mine", 1, "weeks", next), new(own, null, null, null, null, null)])
                {
                    using var saved = await RecurringTransactionsApi.PutAsync(admin, id, edit, ct);
                    Assert.Equal(HttpStatusCode.NotFound, saved.StatusCode);
                }
            }

            await AssertRejectedAsync(
                admin, ownRent, new(others, -1, "Theirs", 1, "weeks", next), ["#/accountId account.unknown {}"], ct);
            Assert.Equal("Rent", (await RecurringTransactionsApi.ReadAsync(other, othersRent, ct)).GetProperty("title").GetString());
        }
    }

    [Fact]
    public async Task An_edit_that_waits_for_whoever_creates_what_is_due_is_rejected()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var today = TransactionsApi.Today;
            var id = await SetUpRentAsync(browser, account, today.AddDays(7), ct);
            var version = await RecurringTransactionsApi.ReadVersionAsync(browser, id, ct);

            // Someone else holds the lock and creates two dates.
            await using var creator = await Database.OpenAsync(app, ct);
            await using var creating = await creator.Database.BeginTransactionAsync(ct);
            var rent = await creator.LockRecurringTransactionAsync(id, ct);
            rent!.NextDate = today.AddDays(-7);
            await creator.CreateDueAsync(rent, DateTimeOffset.UtcNow, ct);
            await creator.SaveChangesAsync(ct);
            var saving = RecurringTransactionsApi.PutAsync(
                browser, id, new Edit(account, -130_000, "Rent", 1, "weeks", today.AddDays(7), ApplyTo: "all"), ct, version);
            await Task.Delay(TimeSpan.FromMilliseconds(500), ct);
            Assert.False(saving.IsCompleted);
            await creating.CommitAsync(ct);
            using var saved = await saving;

            Assert.Equal(HttpStatusCode.Conflict, saved.StatusCode);
            Assert.Equal(
                new[] { today, today.AddDays(-7) }.Select(date => (-120_000L, $"{date:yyyy-MM-dd}")),
                Created(await TransactionsApi.ReadAsync(browser, account, ct)));
            var unchanged = await RecurringTransactionsApi.ReadAsync(browser, id, ct);
            Assert.Equal(-120_000, unchanged.GetProperty("amount").GetInt64());
        }
    }

    [Fact]
    public async Task An_edit_that_waits_for_the_deletion_finds_nothing_and_creates_nothing()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var today = TransactionsApi.Today;
            var id = await SetUpRentAsync(browser, account, today.AddDays(7), ct);
            var version = await RecurringTransactionsApi.ReadVersionAsync(browser, id, ct);

            await using var db = await Database.OpenAsync(app, ct);
            await using var deletion = await db.Database.BeginTransactionAsync(ct);
            await db.RecurringTransactions.Where(recurring => recurring.Id == id).ExecuteDeleteAsync(ct);
            // Moved to today, so that the edit would create a transaction.
            var saving = RecurringTransactionsApi.PutAsync(
                browser, id, new Edit(account, -130_000, "Rent", 1, "weeks", today), ct, version);
            await Task.Delay(TimeSpan.FromMilliseconds(500), ct);
            Assert.False(saving.IsCompleted);
            await deletion.CommitAsync(ct);
            using var saved = await saving;

            Assert.Equal(HttpStatusCode.NotFound, saved.StatusCode);
            Assert.Empty(await RecurringTransactionsApi.ListAsync(browser, ct));
            Assert.Empty((await TransactionsApi.ReadAsync(browser, account, ct)).Transactions);
        }
    }

    [Fact]
    public async Task An_edit_of_an_outdated_version_is_rejected_whatever_the_input_and_creates_nothing()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var next = TransactionsApi.Today.AddDays(7);
            var id = await SetUpRentAsync(browser, account, next, ct);
            var outdated = await RecurringTransactionsApi.ReadVersionAsync(browser, id, ct);
            var unchanged = new Edit(account, -120_000, "Rent", 1, "weeks", next);

            // Saving without changing anything counts as a change, too.
            using var first = await RecurringTransactionsApi.PutAsync(browser, id, unchanged, ct, outdated);
            Assert.Equal(HttpStatusCode.NoContent, first.StatusCode);

            foreach (var edit in (Edit[])[unchanged with { Title = "Flat", NextDate = TransactionsApi.Today }, new(account, null, null, null, null, null)])
            {
                using var rejected = await RecurringTransactionsApi.PutAsync(browser, id, edit, ct, outdated);
                Assert.Equal(HttpStatusCode.Conflict, rejected.StatusCode);
            }

            using var without = await browser.PutAsJsonAsync($"/api/recurring-transactions/{id}", unchanged, ct);
            Assert.Equal(HttpStatusCode.BadRequest, without.StatusCode);
            Assert.Equal("Rent", (await RecurringTransactionsApi.ReadAsync(browser, id, ct)).GetProperty("title").GetString());
            Assert.Empty((await TransactionsApi.ReadAsync(browser, account, ct)).Transactions);
        }
    }

    [Fact]
    public async Task The_version_stays_valid_while_the_User_makes_the_choice_that_an_edit_needs()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var today = TransactionsApi.Today;
            var id = await SetUpRentAsync(browser, account, today, ct);
            var version = await RecurringTransactionsApi.ReadVersionAsync(browser, id, ct);
            var edit = new Edit(account, -130_000, "Rent", 1, "weeks", today.AddDays(7));

            using var asked = await RecurringTransactionsApi.PutAsync(browser, id, edit, ct, version);
            Assert.Equal(["""#/applyTo applyTo.missing {"count":1}"""], await InputErrors.ReadAsync(asked, ct));
            using var saved = await RecurringTransactionsApi.PutAsync(browser, id, edit with { ApplyTo = "all" }, ct, version);

            Assert.Equal(HttpStatusCode.NoContent, saved.StatusCode);
            Assert.Equal([(-130_000, $"{today:yyyy-MM-dd}")], Created(await TransactionsApi.ReadAsync(browser, account, ct)));
        }
    }

    [Fact]
    public async Task Only_the_first_of_several_edits_of_the_same_version_is_saved_and_creates_today_once()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var today = TransactionsApi.Today;
            var id = await SetUpRentAsync(browser, account, today.AddDays(7), ct);
            var version = await RecurringTransactionsApi.ReadVersionAsync(browser, id, ct);

            var saved = await Task.WhenAll(Enumerable.Range(1, 10).Select(number => RecurringTransactionsApi.PutAsync(
                browser,
                id,
                new Edit(account, -number, $"Edit {number}", number, "weeks", today, today.AddYears(number), $"{number}", ApplyTo: "future"),
                ct,
                version)));

            var winner = Assert.Single(Enumerable.Range(1, 10), number => saved[number - 1].StatusCode == HttpStatusCode.NoContent);
            Assert.Equal(9, saved.Count(response => response.StatusCode == HttpStatusCode.Conflict));
            var (amount, date) = Assert.Single(Created(await TransactionsApi.ReadAsync(browser, account, ct)));
            var edited = await RecurringTransactionsApi.ReadAsync(browser, id, ct);
            Assert.Equal((-winner, $"{today:yyyy-MM-dd}"), (amount, date));
            Assert.Equal(winner, edited.GetProperty("intervalCount").GetInt32());
            Assert.Equal(-winner, edited.GetProperty("amount").GetInt64());
            Assert.Equal($"Edit {winner}", edited.GetProperty("title").GetString());
            Assert.Equal($"{winner}", edited.GetProperty("payee").GetString());
            Assert.Equal($"{today.AddDays(7 * winner):yyyy-MM-dd}", edited.GetProperty("nextDate").GetString());
            Assert.Equal($"{today.AddYears(winner):yyyy-MM-dd}", edited.GetProperty("endDate").GetString());
        }
    }

    /// <summary>Makes it look as if dates were missed. What was handled before stays handled.</summary>
    private static async Task MoveNextDateAsync(
        DistributedApplication app, Guid id, DateOnly next, DateOnly? lastHandled, CancellationToken ct)
    {
        await using var db = await Database.OpenAsync(app, ct);
        await db.RecurringTransactions.Where(recurring => recurring.Id == id).ExecuteUpdateAsync(
            update => update
                .SetProperty(recurring => recurring.NextDate, next)
                .SetProperty(recurring => recurring.LastHandledDate, lastHandled),
            ct);
    }

    private static IEnumerable<(long Amount, string Date)> Created((JsonElement Account, List<JsonElement> Transactions) page) =>
        page.Transactions.Select(transaction =>
            (transaction.GetProperty("amount").GetInt64(), transaction.GetProperty("date").GetString()!));

    private static async Task SaveAsync(HttpClient browser, Guid id, Edit edit, CancellationToken ct)
    {
        using var response = await RecurringTransactionsApi.PutAsync(browser, id, edit, ct);
        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
    }

    private static async Task AssertRejectedAsync(
        HttpClient browser, Guid id, Edit edit, string[] errors, CancellationToken ct)
    {
        using var response = await RecurringTransactionsApi.PutAsync(browser, id, edit, ct);
        Assert.Equal(errors, await InputErrors.ReadAsync(response, ct));
    }

    private static Task<Guid> SetUpRentAsync(HttpClient browser, Guid account, DateOnly firstDate, CancellationToken ct) =>
        RecurringTransactionsApi.SetUpAsync(
            browser,
            account,
            new { amount = -120_000, title = "Rent", intervalCount = 1, intervalUnit = "weeks", firstDate, timeZone = "Etc/UTC" },
            ct);
}
