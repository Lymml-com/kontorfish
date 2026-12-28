using System.Text.Json;
using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.Common.Workspaces;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Authentication;
using Kontorfish.Api.IntegrationTests.Features.Transactions;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Kontorfish.Api.IntegrationTests.Features.RecurringTransactions;

/// <summary>Recurring transactions that have another Account instead of a payee, so that they create transfers.</summary>
public sealed class SetUpRecurringTransferTests(SharedApp sharedApp)
{
    [Theory]
    [InlineData(-5_000)]
    [InlineData(5_000)]
    public async Task One_that_is_due_today_creates_both_sides_at_once(long amount)
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var checking = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
            var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);

            var rule = await RecurringTransactionsApi.SetUpAsync(browser, checking, Plan(savings, amount), ct);

            await AssertOnlySideAsync(checking, amount, savings, "Savings");
            await AssertOnlySideAsync(savings, -amount, checking, "Checking");
            var listed = Assert.Single(await RecurringTransactionsApi.ListAsync(browser, ct));
            var read = await RecurringTransactionsApi.ReadAsync(browser, rule, ct);
            foreach (var shown in (JsonElement[])[listed, read])
            {
                Assert.Equal(checking, shown.GetProperty("account").GetProperty("id").GetGuid());
                Assert.Equal(amount, shown.GetProperty("amount").GetInt64());
                Assert.Equal(JsonValueKind.Null, shown.GetProperty("payee").ValueKind);
                Assert.Equal((savings, "Savings"), OtherAccountOf(shown));
            }

            async Task AssertOnlySideAsync(Guid account, long expected, Guid otherId, string otherName)
            {
                var id = Assert.Single((await TransfersApi.ReadAsync(browser, account, ct)).Transactions);
                var side = await TransactionsApi.ReadTransactionAsync(browser, id, ct);
                Assert.Equal(expected, side.GetProperty("amount").GetInt64());
                Assert.Equal($"{TransactionsApi.Today:yyyy-MM-dd}", side.GetProperty("date").GetString());
                Assert.Equal("Savings plan", side.GetProperty("title").GetString());
                Assert.Equal("For the holidays", side.GetProperty("description").GetString());
                Assert.Equal((otherId, otherName), OtherAccountOf(side));
                Assert.Equal(rule, side.GetProperty("recurringTransaction").GetProperty("id").GetGuid());
            }
        }
    }

    [Fact]
    public async Task An_Account_that_a_transfer_cannot_go_to_is_rejected_with_everything_else_that_is_wrong()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        var (other, othersWorkspace) = await OtherUser.SignInAsync(app, ct);
        using (browser)
        using (other)
        {
            var checking = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
            var others = await TransactionsApi.CreateAccountAsync(other, ct);

            await AssertRejectedAsync(checking, "otherAccount.same");
            // The same answer whether it exists or not.
            await AssertRejectedAsync(others, "otherAccount.unknown");
            await AssertRejectedAsync(Guid.NewGuid(), "otherAccount.unknown");

            // Now that the User is a member of both Workspaces, they can reach it.
            await using var db = await Database.OpenAsync(app, ct);
            var user = await db.WorkspaceMembers.Where(m => m.WorkspaceId != othersWorkspace).Select(m => m.UserId).SingleAsync(ct);
            db.Add(new WorkspaceMember { WorkspaceId = othersWorkspace, UserId = user });
            await db.SaveChangesAsync(ct);
            await AssertRejectedAsync(others, "otherAccount.otherWorkspace");

            Assert.Empty(await db.RecurringTransactions.ToListAsync(ct));
            Assert.Empty(await db.Payees.ToListAsync(ct));

            async Task AssertRejectedAsync(Guid otherAccountId, string code)
            {
                using var response = await RecurringTransactionsApi.PostAsync(
                    browser, checking, Plan(otherAccountId, amount: 0, payee: "Bank"), ct);
                Assert.Equal(
                    ["#/amount amount.zero {}", $"#/otherAccountId {code} {{}}", "#/payee payee.withOtherAccount {}"],
                    await InputErrors.ReadAsync(response, ct));
            }
        }
    }

    [Fact]
    public async Task Saving_it_again_keeps_the_other_Account_also_for_what_was_due_before()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var checking = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
            var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);
            var visa = await TransfersApi.CreateAccountAsync(browser, "Visa", ct);
            var today = TransactionsApi.Today;
            var rule = await RecurringTransactionsApi.SetUpAsync(browser, checking, Plan(savings, firstDate: today.AddDays(7)), ct);
            await using (var db = await Database.OpenAsync(app, ct))
            {
                await db.RecurringTransactions.ExecuteUpdateAsync(
                    set => set.SetProperty(r => r.NextDate, today.AddDays(-7)), ct);
            }

            // Whether or not the worker is faster, both missed dates come from the Account before the edit.
            using var moved = await RecurringTransactionsApi.PutAsync(
                browser, rule, Edit(visa, -6_000, nextDate: today.AddDays(14)), ct);
            Assert.Equal(HttpStatusCode.NoContent, moved.StatusCode);

            Assert.Equal(-10_000, (await TransfersApi.ReadAsync(browser, checking, ct)).Balance);
            Assert.Equal(10_000, (await TransfersApi.ReadAsync(browser, savings, ct)).Balance);
            Assert.Empty((await TransfersApi.ReadAsync(browser, visa, ct)).Transactions);
            Assert.Equal((savings, "Savings"), OtherAccountOf(await RecurringTransactionsApi.ReadAsync(browser, rule, ct)));
        }
    }

    [Fact]
    public async Task A_next_date_of_today_creates_both_sides_with_the_edit()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var checking = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
            var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);
            var visa = await TransfersApi.CreateAccountAsync(browser, "Visa", ct);
            var today = TransactionsApi.Today;
            var rule = await RecurringTransactionsApi.SetUpAsync(browser, checking, Plan(savings, firstDate: today.AddDays(7)), ct);

            using var edited = await RecurringTransactionsApi.PutAsync(browser, rule, Edit(visa, 7_000, nextDate: today), ct);

            Assert.Equal(HttpStatusCode.NoContent, edited.StatusCode);
            Assert.Empty((await TransfersApi.ReadAsync(browser, checking, ct)).Transactions);
            Assert.Equal(-7_000, (await TransfersApi.ReadAsync(browser, savings, ct)).Balance);
            Assert.Equal(7_000, (await TransfersApi.ReadAsync(browser, visa, ct)).Balance);
        }
    }

    [Fact]
    public async Task An_edit_can_neither_make_its_own_Account_the_other_one_nor_add_a_payee()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var checking = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
            var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);
            var nextWeek = TransactionsApi.Today.AddDays(7);
            var rule = await RecurringTransactionsApi.SetUpAsync(browser, checking, Plan(savings, firstDate: nextWeek), ct);
            var before = await RecurringTransactionsApi.ReadAsync(browser, rule, ct);

            using var rejected = await RecurringTransactionsApi.PutAsync(
                browser, rule, Edit(savings, 0, payee: "Bank", nextDate: nextWeek), ct);

            Assert.Equal(
                ["#/amount amount.zero {}", "#/otherAccountId otherAccount.same {}", "#/payee payee.withOtherAccount {}"],
                await InputErrors.ReadAsync(rejected, ct));
            Assert.Equal(before.GetRawText(), (await RecurringTransactionsApi.ReadAsync(browser, rule, ct)).GetRawText());
        }
    }

    [Fact]
    public async Task A_created_transfer_stays_deleted_and_the_others_outlive_the_rule()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var checking = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
            var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);
            var today = TransactionsApi.Today;
            var rule = await RecurringTransactionsApi.SetUpAsync(browser, checking, Plan(savings), ct);
            var unwanted = Assert.Single((await TransfersApi.ReadAsync(browser, savings, ct)).Transactions);
            using var deleted = await TransfersApi.DeleteAsync(
                browser, unwanted, await TransfersApi.ReadVersionsAsync(browser, unwanted, ct), ct);
            Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);

            // Handles everything that is due, like the worker.
            await using (var db = await Database.OpenAsync(app, ct))
            {
                await db.CreateDueAsync(rule, TimeProvider.System, ct);
            }

            Assert.Empty((await TransfersApi.ReadAsync(browser, checking, ct)).Transactions);
            Assert.Empty((await TransfersApi.ReadAsync(browser, savings, ct)).Transactions);

            await using (var db = await Database.OpenAsync(app, ct))
            {
                await db.RecurringTransactions.ExecuteUpdateAsync(set => set.SetProperty(r => r.NextDate, today), ct);
                await db.CreateDueAsync(rule, TimeProvider.System, ct);
            }

            using var ended = await RecurringTransactionsApi.DeleteAsync(browser, rule, ct);

            Assert.Equal(HttpStatusCode.NoContent, ended.StatusCode);
            Assert.Equal(-5_000, (await TransfersApi.ReadAsync(browser, checking, ct)).Balance);
            Assert.Equal(5_000, (await TransfersApi.ReadAsync(browser, savings, ct)).Balance);
        }
    }

    [Fact]
    public async Task The_database_refuses_an_other_Account_that_no_transfer_could_use()
    {
        const string check = "CK_RecurringTransactions_OtherAccount";
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var checking = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
            var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);
            var firstDate = TransactionsApi.Today.AddDays(7);
            await using var db = await Database.OpenAsync(app, ct);
            var home = await db.Accounts.Where(a => a.Id == checking).Select(a => a.WorkspaceId).SingleAsync(ct);
            var club = new Workspace();
            db.Add(club);
            await db.SaveChangesAsync(ct);
            var hall = new Account { WorkspaceId = club.Id, Name = "Hall", Type = AccountType.Checking, Currency = "EUR" };
            var dollars = new Account { WorkspaceId = home, Name = "Dollars", Type = AccountType.Checking, Currency = "USD" };
            db.AddRange(hall, dollars);
            await db.SaveChangesAsync(ct);
            var withPayee = await RecurringTransactionsApi.SetUpAsync(
                browser, checking, RecurringTransactionsApi.Weekly("Bank", firstDate), ct);
            var without = await RecurringTransactionsApi.SetUpAsync(
                browser, checking, RecurringTransactionsApi.Weekly(null, firstDate), ct);

            await AssertRefusedAsync(check, withPayee, savings, home);
            await AssertRefusedAsync(check, without, checking, home);
            await AssertRefusedAsync(check, without, savings, null);
            await AssertRefusedAsync("FK_RecurringTransactions_Accounts_OtherAccountId_Currency", without, dollars.Id, home);
            await AssertRefusedAsync("FK_RecurringTransactions_Accounts_AccountId_OtherAccountWorksp~", without, hall.Id, club.Id);
            await AssertRefusedAsync("FK_RecurringTransactions_Accounts_OtherAccountId_OtherAccountW~", without, hall.Id, home);

            async Task AssertRefusedAsync(string constraint, Guid rule, Guid otherAccount, Guid? workspace)
            {
                var refused = await Assert.ThrowsAsync<PostgresException>(() => db.RecurringTransactions
                    .Where(r => r.Id == rule)
                    .ExecuteUpdateAsync(
                        set => set.SetProperty(r => r.OtherAccountId, otherAccount).SetProperty(r => r.OtherAccountWorkspaceId, workspace),
                        ct));
                Assert.Equal(constraint, refused.ConstraintName);
            }
        }
    }

    private static object Plan(
        Guid otherAccountId, long amount = -5_000, string? payee = null, DateOnly? firstDate = null) => new
        {
            amount,
            title = "Savings plan",
            payee,
            otherAccountId,
            description = "For the holidays",
            intervalCount = 1,
            intervalUnit = "weeks",
            firstDate = firstDate ?? TransactionsApi.Today,
            timeZone = "Etc/UTC",
        };

    private static object Edit(Guid accountId, long amount, DateOnly nextDate, string? payee = null) => new
    {
        accountId,
        amount,
        title = "Savings plan",
        payee,
        description = "For the holidays",
        intervalCount = 1,
        intervalUnit = "weeks",
        nextDate,
        applyTo = "future",
    };

    private static (Guid, string?) OtherAccountOf(JsonElement shown)
    {
        var other = shown.GetProperty("otherAccount");
        return (other.GetProperty("id").GetGuid(), other.GetProperty("name").GetString());
    }
}
