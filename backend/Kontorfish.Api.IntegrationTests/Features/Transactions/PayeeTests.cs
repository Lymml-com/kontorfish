using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Workspaces;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Authentication;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Kontorfish.Api.IntegrationTests.Features.Transactions;

/// <summary>How saving transactions finds, creates and deletes payees.</summary>
public sealed class PayeeTests(SharedApp sharedApp)
{
    [Theory]
    [InlineData("Rewe", "rewe")]
    [InlineData("Rewe", "  REWE ")]
    [InlineData("Bäckerei Öztürk", "BÄCKEREI ÖZTÜRK")]
    [InlineData("Пятёрочка", "пЯТЁРОЧКА")]
    public async Task The_same_name_uses_the_existing_payee_and_keeps_its_spelling(string existing, string entered)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var first = await PayeesApi.RecordAsync(browser, account, existing, ct);

            var created = await PayeesApi.RecordAsync(browser, account, entered, ct);
            var edited = await PayeesApi.RecordAsync(browser, account, null, ct);
            await PayeesApi.SetAsync(browser, edited, account, entered, ct);

            Assert.Equal(existing, await PayeesApi.ReadAsync(browser, created, ct));
            Assert.Equal(existing, await PayeesApi.ReadAsync(browser, edited, ct));
            Assert.Equal(existing, await PayeesApi.ReadAsync(browser, first, ct));
            Assert.Equal([existing], await PayeesApi.ListAsync(app, ct));
        }
    }

    [Fact]
    public async Task The_spelling_stays_even_if_only_the_edited_transaction_uses_it()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var id = await PayeesApi.RecordAsync(browser, account, "Rewe", ct);

            await PayeesApi.SetAsync(browser, id, account, "REWE", ct);

            Assert.Equal("Rewe", await PayeesApi.ReadAsync(browser, id, ct));
            Assert.Equal(["Rewe"], await PayeesApi.ListAsync(app, ct));
        }
    }

    [Theory]
    [InlineData("another payee", "Edeka")]
    [InlineData("no payee")]
    [InlineData("deletion")]
    [InlineData("transfer")]
    public async Task A_payee_disappears_with_its_last_mention(string removal, params string[] left)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
            var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);
            var first = await PayeesApi.RecordAsync(browser, account, "Rewe", ct);
            // In another Account of the same Workspace.
            var last = await PayeesApi.RecordAsync(browser, savings, "Rewe", ct);

            await RemoveAsync(first, account, savings);
            Assert.Equal("Rewe", await PayeesApi.ReadAsync(browser, last, ct));
            Assert.Equal([.. left, "Rewe"], await PayeesApi.ListAsync(app, ct));

            await RemoveAsync(last, savings, account);
            Assert.Equal(left, await PayeesApi.ListAsync(app, ct));

            async Task RemoveAsync(Guid id, Guid accountId, Guid otherAccountId)
            {
                using var response = removal switch
                {
                    "another payee" => await TransactionsApi.PutAsync(browser, id, PayeesApi.Expense(accountId, "Edeka"), ct),
                    "no payee" => await TransactionsApi.PutAsync(browser, id, PayeesApi.Expense(accountId, " "), ct),
                    "deletion" => await TransactionsApi.DeleteAsync(browser, id, ct),
                    _ => await TransactionsApi.PutAsync(
                        browser,
                        id,
                        new { accountId, otherAccountId, amount = -100, date = "2026-12-01", title = "Savings plan", timeZone = "UTC" },
                        ct),
                };
                Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
            }
        }
    }

    [Fact]
    public async Task A_transfer_that_ends_can_create_a_payee()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, _, side, _) = await TransfersApi.RecordBetweenNewAccountsAsync(browser, ct);
            Assert.Empty(await PayeesApi.ListAsync(app, ct));

            using var ended = await TransfersApi.PutAsync(
                browser,
                side,
                new
                {
                    accountId = checking,
                    amount = -100,
                    date = "2026-12-01",
                    title = "Shopping",
                    payee = "Rewe",
                    timeZone = "UTC",
                    acceptOtherSideDeletion = true,
                },
                await TransfersApi.ReadVersionsAsync(browser, side, ct),
                ct);

            Assert.Equal(HttpStatusCode.NoContent, ended.StatusCode);
            Assert.Equal("Rewe", await PayeesApi.ReadAsync(browser, side, ct));
            Assert.Equal(["Rewe"], await PayeesApi.ListAsync(app, ct));
        }
    }

    [Fact]
    public async Task What_is_rejected_neither_creates_nor_deletes_a_payee()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var id = await PayeesApi.RecordAsync(browser, account, "Rewe", ct);
            var version = await TransactionsApi.ReadVersionAsync(browser, id, ct);

            using var edited = await TransactionsApi.PutAsync(browser, id, PayeesApi.Expense(account, "Edeka"), ct, version + 1);
            using var deleted = await TransactionsApi.DeleteAsync(browser, id, ct, version + 1);
            using var invalid = await TransactionsApi.PostAsync(
                browser, account, new { amount = 0, date = "2026-12-01", title = "Shopping", payee = "Aldi", timeZone = "UTC" }, ct);

            Assert.Equal(
                [HttpStatusCode.Conflict, HttpStatusCode.Conflict, HttpStatusCode.BadRequest],
                [edited.StatusCode, deleted.StatusCode, invalid.StatusCode]);
            Assert.Equal("Rewe", await PayeesApi.ReadAsync(browser, id, ct));
            Assert.Equal(["Rewe"], await PayeesApi.ListAsync(app, ct));
        }
    }

    [Fact]
    public async Task Each_Workspace_has_its_own_payees()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, admin) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        var (other, _) = await OtherUser.SignInAsync(app, ct);
        using (admin)
        using (other)
        {
            var own = await TransactionsApi.CreateAccountAsync(admin, ct);
            var others = await TransactionsApi.CreateAccountAsync(other, ct);
            var ownId = await PayeesApi.RecordAsync(admin, own, "Rewe", ct);
            var othersId = await PayeesApi.RecordAsync(other, others, "REWE", ct);
            Assert.Equal("Rewe", await PayeesApi.ReadAsync(admin, ownId, ct));
            Assert.Equal("REWE", await PayeesApi.ReadAsync(other, othersId, ct));

            using var deleted = await TransactionsApi.DeleteAsync(admin, ownId, ct);

            Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
            Assert.Equal(["REWE"], await PayeesApi.ListAsync(app, ct));
        }
    }

    [Fact]
    public async Task A_payee_with_the_name_of_an_Account_makes_no_transfer()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var checking = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
            var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);

            var id = await PayeesApi.RecordAsync(browser, checking, "Savings", ct);

            Assert.Equal("Savings", await PayeesApi.ReadAsync(browser, id, ct));
            Assert.Empty((await TransfersApi.ReadAsync(browser, savings, ct)).Transactions);
            Assert.Equal(["Savings"], await PayeesApi.ListAsync(app, ct));
        }
    }

    /// <summary>The API refuses such a move (<c>account.otherWorkspace</c>), so this one uses what every slice shares.</summary>
    [Fact]
    public async Task A_transaction_that_moves_to_another_Workspace_gets_the_payee_there()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var business = await AddAccountInNewWorkspaceAsync(app, ct);
            var id = await PayeesApi.RecordAsync(browser, account, "Rewe", ct);

            await using var db = await Database.OpenAsync(app, ct);
            await using var moving = await db.Database.BeginTransactionAsync(ct);
            var sides = await db.LockSidesAsync(id, ct);
            var previous = sides!.Transaction.PayeeId!.Value;
            var target = await db.Accounts.SingleAsync(a => a.Id == business, ct);
            await db.LockPayeesAsync([target.WorkspaceId, sides.Transaction.PayeeWorkspaceId!.Value], ct);
            var payee = await db.FindOrCreatePayeeAsync(business, "REWE", ct);
            await db.Transactions.Where(t => t.Id == id).ExecuteUpdateAsync(
                update => update
                    .SetProperty(t => t.AccountId, business)
                    .SetProperty(t => t.PayeeId, payee.Id)
                    .SetProperty(t => t.PayeeWorkspaceId, payee.WorkspaceId),
                ct);
            await db.DeleteUnusedPayeesAsync([previous], ct);
            await moving.CommitAsync(ct);

            var left = Assert.Single(await db.Payees.AsNoTracking().ToListAsync(ct));
            Assert.Equal((target.WorkspaceId, "REWE"), (left.WorkspaceId, left.Name));
        }
    }

    [Fact]
    public async Task The_database_refuses_the_same_name_twice_and_a_payee_of_another_Workspace()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var workspace = await PayeesApi.WorkspaceOfAsync(app, account, ct);
            var business = await PayeesApi.WorkspaceOfAsync(app, await AddAccountInNewWorkspaceAsync(app, ct), ct);
            var id = await PayeesApi.RecordAsync(browser, account, "Ökoladen", ct);
            Payee othersPayee;
            await using (var db = await Database.OpenAsync(app, ct))
            {
                othersPayee = new Payee { WorkspaceId = business, Name = "ökoladen" };
                db.Payees.Add(othersPayee);
                await db.SaveChangesAsync(ct);
            }

            await AssertNameRefusedAsync("IX_Payees_WorkspaceId_NormalizedName", "ÖKOLADEN");
            await AssertNameRefusedAsync("CK_Payees_Name", " Ökoladen");
            await AssertNameRefusedAsync("CK_Payees_Name", "");
            await AssertPayeeRefusedAsync("FK_Transactions_Accounts_AccountId_PayeeWorkspaceId", othersPayee.Id, business);
            await AssertPayeeRefusedAsync("FK_Transactions_Payees_PayeeId_PayeeWorkspaceId", othersPayee.Id, workspace);
            await AssertPayeeRefusedAsync("CK_Transactions_Payee", othersPayee.Id, null);
            Assert.Equal("Ökoladen", await PayeesApi.ReadAsync(browser, id, ct));

            async Task AssertNameRefusedAsync(string constraint, string name)
            {
                await using var db = await Database.OpenAsync(app, ct);
                db.Payees.Add(new Payee { WorkspaceId = workspace, Name = name });
                var refused = await Assert.ThrowsAsync<DbUpdateException>(() => db.SaveChangesAsync(ct));
                Assert.Equal(constraint, Assert.IsType<PostgresException>(refused.InnerException).ConstraintName);
            }

            async Task AssertPayeeRefusedAsync(string constraint, Guid payeeId, Guid? payeeWorkspaceId)
            {
                await using var db = await Database.OpenAsync(app, ct);
                var refused = await Assert.ThrowsAsync<PostgresException>(() => db.Transactions.Where(t => t.Id == id).ExecuteUpdateAsync(
                    update => update.SetProperty(t => t.PayeeId, payeeId).SetProperty(t => t.PayeeWorkspaceId, payeeWorkspaceId), ct));
                Assert.Equal(constraint, refused.ConstraintName);
            }
        }
    }

    /// <summary>No endpoint can add a second Workspace yet.</summary>
    private static async Task<Guid> AddAccountInNewWorkspaceAsync(DistributedApplication app, CancellationToken ct)
    {
        await using var db = await Database.OpenAsync(app, ct);
        var business = new Workspace();
        db.Add(business);
        await db.SaveChangesAsync(ct);
        var account = new Account { WorkspaceId = business.Id, Name = "Business", Type = AccountType.Cash, Currency = "EUR" };
        db.Add(account);
        await db.SaveChangesAsync(ct);
        return account.Id;
    }
}
