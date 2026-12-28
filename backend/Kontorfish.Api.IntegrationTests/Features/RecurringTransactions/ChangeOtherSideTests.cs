using System.Text.Json;
using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.Common.Workspaces;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Authentication;
using Kontorfish.Api.IntegrationTests.Features.Transactions;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.IntegrationTests.Features.RecurringTransactions;

/// <summary>Edits that change the other side of a recurring transaction between a payee, an Account and nothing (ADR 0019).</summary>
public sealed class ChangeOtherSideTests(SharedApp sharedApp)
{
    [Theory]
    [InlineData(null)]
    [InlineData("future")]
    [InlineData("all")]
    public async Task With_an_Account_before_or_after_only_future_transactions_change_whatever_the_choice(string? applyTo)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, savings, visa) = await CreateAccountsAsync(browser, ct);
            foreach (var (before, after) in new (Side Before, Side After)[]
            {
                (new("Landlord"), new(null, savings)),
                (new(null), new(null, savings)),
                (new(null, savings), new(null, visa)),
                (new(null, savings), new("Landlord")),
                // The payee can have the name of the Account.
                (new(null, savings), new("Savings")),
                (new(null, savings), new(null)),
            })
            {
                var rule = await RecurringTransactionsApi.SetUpAsync(browser, checking, Plan(before), ct);
                var created = await ReadAllAsync(browser, [checking, savings, visa], ct);

                await SaveAsync(browser, rule, Edit(checking, after, applyTo: applyTo), ct);

                Assert.Equal(created, await ReadAllAsync(browser, [checking, savings, visa], ct));
                Assert.Equal(after, SideOf(await RecurringTransactionsApi.ReadAsync(browser, rule, ct)));

                await MakeDueAsync(app, rule, TransactionsApi.Today, ct);
                await RecurringTransactionsApi.CreateDueAsync(app, rule, ct);
                var added = (await ReadAllAsync(browser, [checking, savings, visa], ct)).Except(created)
                    .Select(transaction => JsonElement.Parse(transaction)).ToList();
                Assert.Equal(after, SideOf(Assert.Single(added, transaction => AccountOf(transaction) == checking)));
                Assert.Equal(
                    after.OtherAccountId is { } other ? [(other, 5_000L)] : [],
                    added.Where(transaction => AccountOf(transaction) != checking)
                        .Select(transaction => (AccountOf(transaction), transaction.GetProperty("amount").GetInt64())));
            }
        }
    }

    [Theory]
    [InlineData("payee")]
    [InlineData("Account")]
    public async Task All_still_applies_what_else_changes_but_not_the_new_other_side(string before)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, savings, visa) = await CreateAccountsAsync(browser, ct);
            var old = before == "payee" ? new Side("Landlord") : new Side(null, savings);
            var rule = await RecurringTransactionsApi.SetUpAsync(browser, checking, Plan(old), ct);
            var saved = await RecurringTransactionsApi.ReadAsync(browser, rule, ct);
            object EditFor(string? applyTo) =>
                Edit(checking, new(null, visa), -6_000, "Holidays", "Every week", applyTo: applyTo);

            using var asked = await RecurringTransactionsApi.PutAsync(browser, rule, EditFor(null), ct);
            Assert.Equal(["#/applyTo applyTo.missing {\"count\":1}"], await InputErrors.ReadAsync(asked, ct));
            Assert.Equal(saved.GetRawText(), (await RecurringTransactionsApi.ReadAsync(browser, rule, ct)).GetRawText());

            await SaveAsync(browser, rule, EditFor("all"), ct);

            var created = JsonElement.Parse(Assert.Single(await ReadAllAsync(browser, [checking], ct)));
            Assert.Equal((-6_000, "Holidays", "Every week", old), FieldsOf(created));
            Assert.Equal(
                before == "payee" ? [] : [(6_000, "Holidays", "Every week", new Side(null, checking))],
                (await ReadAllAsync(browser, [savings], ct)).Select(side => FieldsOf(JsonElement.Parse(side))));
            Assert.Empty(await ReadAllAsync(browser, [visa], ct));
            Assert.Equal(new Side(null, visa), SideOf(await RecurringTransactionsApi.ReadAsync(browser, rule, ct)));
            Assert.Equal(before == "payee" ? ["Landlord"] : [], await PayeesApi.ListAsync(app, ct));
        }
    }

    [Fact]
    public async Task What_was_due_before_the_edit_has_the_old_other_side_and_what_the_edit_makes_due_the_new_one()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, savings, visa) = await CreateAccountsAsync(browser, ct);
            var today = TransactionsApi.Today;
            foreach (var (before, after) in new (Side Before, Side After)[]
            {
                (new("Landlord"), new(null, savings)),
                (new(null, savings), new(null, visa)),
                (new(null, savings), new("Landlord")),
            })
            {
                var rule = await RecurringTransactionsApi.SetUpAsync(browser, checking, Plan(before, today.AddDays(7)), ct);
                await MakeDueAsync(app, rule, today.AddDays(-8), ct);

                // Whether or not the worker is faster.
                await SaveAsync(browser, rule, Edit(checking, after, nextDate: today), ct);

                await using var db = await Database.OpenAsync(app, ct);
                var ids = await db.CreatedBy(rule).OrderBy(t => t.Date).Select(t => t.Id).ToListAsync(ct);
                List<Side> sides = [];
                foreach (var id in ids)
                {
                    sides.Add(SideOf(await TransactionsApi.ReadTransactionAsync(browser, id, ct)));
                }

                Assert.Equal([before, before, after], sides);
            }
        }
    }

    [Fact]
    public async Task A_payee_is_deleted_with_its_last_mention_and_found_or_created_when_it_replaces_an_Account()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, savings, _) = await CreateAccountsAsync(browser, ct);
            await PayeesApi.RecordAsync(browser, checking, "Bank", ct);
            var rule = await RecurringTransactionsApi.SetUpAsync(
                browser, checking, Plan(new("Landlord"), TransactionsApi.Today.AddDays(7)), ct);
            Assert.Equal(["Bank", "Landlord"], await PayeesApi.ListAsync(app, ct));

            foreach (var (after, shown, payees) in new (Side After, string? Shown, string[] Payees)[]
            {
                (new(null, savings), null, ["Bank"]),
                (new("Agency"), "Agency", ["Agency", "Bank"]),
                (new(null, savings), null, ["Bank"]),
                (new("BANK"), "Bank", ["Bank"]),
                // A transaction still names it.
                (new(null, savings), null, ["Bank"]),
            })
            {
                await SaveAsync(browser, rule, Edit(checking, after), ct);
                Assert.Equal(shown, SideOf(await RecurringTransactionsApi.ReadAsync(browser, rule, ct)).Payee);
                Assert.Equal(payees, await PayeesApi.ListAsync(app, ct));
            }
        }
    }

    [Fact]
    public async Task An_Account_that_a_transfer_cannot_go_to_is_rejected_and_nothing_is_saved()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        var (stranger, othersWorkspace) = await OtherUser.SignInAsync(app, ct);
        using (browser)
        using (stranger)
        {
            var (checking, savings, visa) = await CreateAccountsAsync(browser, ct);
            var others = await TransactionsApi.CreateAccountAsync(stranger, ct);
            var rule = await RecurringTransactionsApi.SetUpAsync(browser, checking, Plan(new(null, savings)), ct);
            var before = await ReadEverythingAsync();

            // The Account after the edit counts, not the one before it.
            await AssertRejectedAsync(savings, savings, "otherAccount.same");
            // The same answer whether it exists or not.
            await AssertRejectedAsync(checking, others, "otherAccount.unknown");
            await AssertRejectedAsync(checking, Guid.NewGuid(), "otherAccount.unknown");

            // Now that the User is a member of both Workspaces, they can reach it.
            await using var db = await Database.OpenAsync(app, ct);
            var user = await db.WorkspaceMembers.Where(m => m.WorkspaceId != othersWorkspace).Select(m => m.UserId).SingleAsync(ct);
            db.Add(new WorkspaceMember { WorkspaceId = othersWorkspace, UserId = user });
            await db.SaveChangesAsync(ct);
            await AssertRejectedAsync(checking, others, "otherAccount.otherWorkspace");

            var home = await db.Accounts.Where(a => a.Id == checking).Select(a => a.WorkspaceId).SingleAsync(ct);
            // No endpoint creates one in another currency yet.
            var dollars = new Account { WorkspaceId = home, Name = "Dollars", Type = AccountType.Checking, Currency = "USD" };
            db.Add(dollars);
            await db.SaveChangesAsync(ct);
            await AssertRejectedAsync(checking, dollars.Id, "otherAccount.otherCurrency");

            // Both can change at once, also to each other.
            await SaveAsync(browser, rule, Edit(savings, new(null, checking)), ct);
            await SaveAsync(browser, rule, Edit(checking, new(null, visa)), ct);

            async Task AssertRejectedAsync(Guid accountId, Guid otherAccountId, string code)
            {
                using var response = await RecurringTransactionsApi.PutAsync(
                    browser, rule, Edit(accountId, new("Bank", otherAccountId), amount: 0, applyTo: "all"), ct);
                Assert.Equal(
                    ["#/amount amount.zero {}", $"#/otherAccountId {code} {{}}", "#/payee payee.withOtherAccount {}"],
                    await InputErrors.ReadAsync(response, ct));
                Assert.Equal(before, await ReadEverythingAsync());
            }

            async Task<List<string>> ReadEverythingAsync() =>
            [
                (await RecurringTransactionsApi.ReadAsync(browser, rule, ct)).GetRawText(),
                .. await ReadAllAsync(browser, [checking, savings, visa], ct),
                .. await PayeesApi.ListAsync(app, ct),
            ];
        }
    }

    [Fact]
    public async Task An_edit_of_an_outdated_version_saves_nothing()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, savings, visa) = await CreateAccountsAsync(browser, ct);
            var rule = await RecurringTransactionsApi.SetUpAsync(browser, checking, Plan(new("Landlord")), ct);
            var opened = await RecurringTransactionsApi.ReadVersionAsync(browser, rule, ct);
            await SaveAsync(browser, rule, Edit(checking, new(null, savings)), ct);
            var created = await ReadAllAsync(browser, [checking, savings, visa], ct);

            foreach (var side in (Side[])[new(null, visa), new("Bank"), new(null)])
            {
                using var outdated = await RecurringTransactionsApi.PutAsync(
                    browser, rule, Edit(checking, side, -6_000, "Holidays", applyTo: "all"), ct, opened);
                Assert.Equal(HttpStatusCode.Conflict, outdated.StatusCode);
            }

            Assert.Equal(new Side(null, savings), SideOf(await RecurringTransactionsApi.ReadAsync(browser, rule, ct)));
            Assert.Equal(created, await ReadAllAsync(browser, [checking, savings, visa], ct));
            Assert.Equal(["Landlord"], await PayeesApi.ListAsync(app, ct));
        }
    }

    [Fact]
    public async Task Edits_that_overlap_with_the_worker_never_create_half_a_transfer_or_lose_a_payee()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, savings, visa) = await CreateAccountsAsync(browser, ct);
            var today = TransactionsApi.Today;
            var rule = await RecurringTransactionsApi.SetUpAsync(browser, checking, Plan(new("P0"), today.AddDays(7)), ct);
            for (var round = 1; round <= 24; round++)
            {
                var side = (round % 4) switch
                {
                    1 => new Side(null, savings),
                    2 => new Side(null, visa),
                    3 => new Side(null),
                    _ => new Side($"P{round}"),
                };
                var payee = await PayeesApi.RecordAsync(browser, checking, $"P{round}", ct);
                await MakeDueAsync(app, rule, today, ct);
                var before = SideOf(await RecurringTransactionsApi.ReadAsync(browser, rule, ct));
                var version = await RecurringTransactionsApi.ReadVersionAsync(browser, rule, ct);
                await using var db = await Database.OpenAsync(app, ct);
                var known = await db.Transactions.Select(t => t.Id).ToListAsync(ct);

                var creating = RecurringTransactionsApi.CreateDueAsync(app, rule, ct);
                var responses = await Task.WhenAll(
                    RecurringTransactionsApi.PutAsync(
                        browser, rule, Edit(checking, side, -5_000 - round, nextDate: today, applyTo: "all"), ct, version),
                    TransactionsApi.DeleteAsync(browser, payee, ct));
                await creating;

                Assert.True(responses[0].StatusCode is HttpStatusCode.NoContent or HttpStatusCode.Conflict, $"{responses[0]}");
                Assert.Equal(HttpStatusCode.NoContent, responses[1].StatusCode);
                // Due once, whoever was first, and so with the other side from before the edit.
                var transactions = await db.Transactions.AsNoTracking().ToDictionaryAsync(t => t.Id, ct);
                var added = Assert.Single(transactions.Values, t => t.RecurringTransactionId == rule && !known.Contains(t.Id));
                Assert.Equal(before, SideOf(await TransactionsApi.ReadTransactionAsync(browser, added.Id, ct)));
                Assert.All(transactions.Values.Where(t => t.OtherSideId is not null), t =>
                {
                    var linked = transactions[t.OtherSideId!.Value];
                    Assert.Equal((t.Id, -t.Amount), (linked.OtherSideId, linked.Amount));
                });
                Assert.Empty(await db.Payees
                    .Where(p => !db.Transactions.Any(t => t.PayeeId == p.Id) && !db.RecurringTransactions.Any(r => r.PayeeId == p.Id))
                    .ToListAsync(ct));

                if (responses[0].StatusCode == HttpStatusCode.Conflict)
                {
                    await SaveAsync(browser, rule, Edit(checking, side, applyTo: "future"), ct);
                }
            }
        }
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task An_edit_waits_for_whoever_creates_what_is_due_and_the_other_way_around(bool editFirst)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, savings, visa) = await CreateAccountsAsync(browser, ct);
            var today = TransactionsApi.Today;
            var rule = await RecurringTransactionsApi.SetUpAsync(browser, checking, Plan(new(null, savings), today.AddDays(7)), ct);
            var version = await RecurringTransactionsApi.ReadVersionAsync(browser, rule, ct);

            // Holds up both, so that the second one waits for the first one.
            await using var db = await Database.OpenAsync(app, ct);
            await using var holding = await db.Database.BeginTransactionAsync(ct);
            await db.LockRecurringTransactionAsync(rule, ct);
            Task<HttpResponseMessage> EditAsync() =>
                RecurringTransactionsApi.PutAsync(browser, rule, Edit(checking, new(null, visa), nextDate: today), ct, version);
            var editing = editFirst ? EditAsync() : null;
            await Task.Delay(TimeSpan.FromMilliseconds(500), ct);
            var creating = CreateDueTodayAsync();
            await Task.Delay(TimeSpan.FromMilliseconds(500), ct);
            editing ??= EditAsync();
            await Task.Delay(TimeSpan.FromMilliseconds(500), ct);
            Assert.False(editing.IsCompleted);
            Assert.False(creating.IsCompleted);
            await holding.CommitAsync(ct);

            using var edited = await editing;
            await creating;
            Assert.Equal(editFirst ? HttpStatusCode.NoContent : HttpStatusCode.Conflict, edited.StatusCode);
            var (used, unused) = editFirst ? (visa, savings) : (savings, visa);
            Assert.Equal(-5_000, (await TransfersApi.ReadAsync(browser, checking, ct)).Balance);
            Assert.Equal(5_000, (await TransfersApi.ReadAsync(browser, used, ct)).Balance);
            Assert.Empty((await TransfersApi.ReadAsync(browser, unused, ct)).Transactions);

            // What the worker does on the day it is due, which is today unless the edit has handled that already.
            async Task CreateDueTodayAsync()
            {
                await using var worker = await Database.OpenAsync(app, ct);
                await using var transaction = await worker.Database.BeginTransactionAsync(ct);
                var recurring = await worker.LockRecurringTransactionAsync(rule, ct);
                if (recurring!.LastHandledDate is null)
                {
                    recurring.NextDate = today;
                }

                await worker.CreateDueAsync(recurring, DateTimeOffset.UtcNow, ct);
                await worker.SaveChangesAsync(ct);
                await transaction.CommitAsync(ct);
            }
        }
    }

    private static async Task<(Guid Checking, Guid Savings, Guid Visa)> CreateAccountsAsync(HttpClient browser, CancellationToken ct) => (
        await TransfersApi.CreateAccountAsync(browser, "Checking", ct),
        await TransfersApi.CreateAccountAsync(browser, "Savings", ct),
        await TransfersApi.CreateAccountAsync(browser, "Visa", ct));

    /// <summary>Everything about the transactions of these Accounts, including their versions.</summary>
    private static async Task<List<string>> ReadAllAsync(HttpClient browser, Guid[] accounts, CancellationToken ct)
    {
        List<string> all = [];
        foreach (var account in accounts)
        {
            foreach (var id in (await TransfersApi.ReadAsync(browser, account, ct)).Transactions.Order())
            {
                all.Add((await TransactionsApi.ReadTransactionAsync(browser, id, ct)).GetRawText());
            }
        }

        return all;
    }

    /// <summary>So that the date is due, whether or not it was handled before.</summary>
    private static async Task MakeDueAsync(DistributedApplication app, Guid rule, DateOnly nextDate, CancellationToken ct)
    {
        await using var db = await Database.OpenAsync(app, ct);
        await db.RecurringTransactions.Where(r => r.Id == rule)
            .ExecuteUpdateAsync(set => set.SetProperty(r => r.NextDate, nextDate), ct);
    }

    private static async Task SaveAsync(HttpClient browser, Guid rule, object edit, CancellationToken ct)
    {
        using var saved = await RecurringTransactionsApi.PutAsync(browser, rule, edit, ct);
        Assert.Equal(HttpStatusCode.NoContent, saved.StatusCode);
    }

    /// <summary>Where the money goes to or comes from: a payee, an Account or nothing.</summary>
    private sealed record Side(string? Payee, Guid? OtherAccountId = null);

    private static object Plan(Side side, DateOnly? firstDate = null) => new
    {
        amount = -5_000,
        title = "Plan",
        payee = side.Payee,
        otherAccountId = side.OtherAccountId,
        intervalCount = 1,
        intervalUnit = "weeks",
        firstDate = firstDate ?? TransactionsApi.Today,
        timeZone = "Etc/UTC",
    };

    private static object Edit(
        Guid accountId,
        Side side,
        long amount = -5_000,
        string title = "Plan",
        string? description = null,
        DateOnly? nextDate = null,
        string? applyTo = null) => new
        {
            accountId,
            amount,
            title,
            payee = side.Payee,
            otherAccountId = side.OtherAccountId,
            description,
            intervalCount = 1,
            intervalUnit = "weeks",
            nextDate = nextDate ?? TransactionsApi.Today.AddDays(7),
            applyTo,
        };

    /// <summary>The other side of a transaction or recurring transaction.</summary>
    private static Side SideOf(JsonElement shown)
    {
        var other = shown.GetProperty("otherAccount");
        var payee = shown.GetProperty("payee");
        return new(
            // Recurring transactions still have only its name.
            payee.ValueKind == JsonValueKind.Object ? PayeesApi.NameIn(shown) : payee.GetString(),
            other.ValueKind == JsonValueKind.Null ? null : other.GetProperty("id").GetGuid());
    }

    private static (long Amount, string? Title, string? Description, Side Side) FieldsOf(JsonElement transaction) => (
        transaction.GetProperty("amount").GetInt64(),
        transaction.GetProperty("title").GetString(),
        transaction.GetProperty("description").GetString(),
        SideOf(transaction));

    private static Guid AccountOf(JsonElement transaction) => transaction.GetProperty("account").GetProperty("id").GetGuid();
}
