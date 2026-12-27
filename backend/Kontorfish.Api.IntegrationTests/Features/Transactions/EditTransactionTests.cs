using System.Text.Json;
using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Workspaces;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Authentication;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.IntegrationTests.Features.Transactions;

public sealed class EditTransactionTests(SharedApp sharedApp)
{
    [Fact]
    public async Task Every_field_can_be_changed_and_counts_towards_the_balance()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct, startingBalance: 10_000);
            var id = await TransactionsApi.RecordAsync(
                browser, account, "Groceries", -1_250, new DateOnly(2026, 12, 1), ct, acceptBeforeStart: true);

            using var toIncome = await TransactionsApi.PutAsync(
                browser,
                id,
                new
                {
                    accountId = account,
                    amount = 300,
                    date = "2026-11-30",
                    title = " Refund ",
                    payee = " Corner shop ",
                    description = "Stale\nbread",
                    timeZone = "UTC",
                    acceptBeforeStart = true,
                },
                ct);

            Assert.Equal(HttpStatusCode.NoContent, toIncome.StatusCode);
            var refund = await TransactionsApi.ReadTransactionAsync(browser, id, ct);
            Assert.Equal(id, refund.GetProperty("id").GetGuid());
            Assert.Equal(
                (account, "Wallet", "EUR"),
                (refund.GetProperty("account").GetProperty("id").GetGuid(),
                    refund.GetProperty("account").GetProperty("name").GetString(),
                    refund.GetProperty("account").GetProperty("currency").GetString()));
            Assert.Equal((300, "2026-11-30", "Refund", "Corner shop", "Stale\nbread"), Entered(refund));
            Assert.Equal(10_300, await ReadBalanceAsync(browser, account, ct));

            // What is left out is removed.
            using var toExpense = await TransactionsApi.PutAsync(
                browser, id, new { accountId = account, amount = -300, date = "2026-11-30", title = "Bread", timeZone = "UTC" }, ct);

            Assert.Equal(HttpStatusCode.NoContent, toExpense.StatusCode);
            Assert.Equal(
                (-300, "2026-11-30", "Bread", null, null),
                Entered(await TransactionsApi.ReadTransactionAsync(browser, id, ct)));
            Assert.Equal(9_700, await ReadBalanceAsync(browser, account, ct));
        }
    }

    [Fact]
    public async Task The_moment_of_entry_and_the_time_zone_stay_as_they_were()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var id = await TransactionsApi.RecordAsync(browser, account, "Coffee", -350, new DateOnly(2026, 12, 1), ct);
            await using var db = await Database.OpenAsync(app, ct);
            var before = await db.Transactions.AsNoTracking().SingleAsync(ct);

            using var response = await TransactionsApi.PutAsync(
                browser, id, new { accountId = account, amount = -400, date = "2026-12-02", title = "Tea", timeZone = "Asia/Tokyo" }, ct);

            Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
            var after = await db.Transactions.AsNoTracking().SingleAsync(ct);
            Assert.Equal("Tea", after.Title);
            Assert.Equal((before.CreatedAt, "UTC"), (after.CreatedAt, after.TimeZone));
        }
    }

    [Fact]
    public async Task The_same_rules_apply_as_when_recording_one()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var id = await TransactionsApi.RecordAsync(browser, account, "Coffee", -350, new DateOnly(2026, 12, 1), ct);

            using var missing = await TransactionsApi.PutAsync(browser, id, new { }, ct);
            Assert.Equal(
                ["#/accountId account.unknown {}", "#/amount amount.missing {}", "#/date date.missing {}", "#/title title.missing {}", "#/timeZone timeZone.unknown {}"],
                await InputErrors.ReadAsync(missing, ct));
            using var invalid = await TransactionsApi.PutAsync(
                browser,
                id,
                new
                {
                    accountId = account,
                    amount = -1_000_000_000_001,
                    date = "0226-12-31",
                    title = new string('a', 101),
                    payee = new string('a', 101),
                    description = new string('a', 5_001),
                    timeZone = "UTC",
                },
                ct);
            Assert.Equal(
                [
                    """#/amount amount.tooLarge {"max":1000000000000,"currency":"EUR"}""",
                    """#/date date.tooEarly {"min":"1900-01-01"}""",
                    """#/title title.tooLong {"max":100}""",
                    """#/payee payee.tooLong {"max":100}""",
                    """#/description description.tooLong {"max":5000}""",
                ],
                await InputErrors.ReadAsync(invalid, ct));

            Assert.Equal(
                (-350, "2026-12-01", "Coffee", null, null),
                Entered(await TransactionsApi.ReadTransactionAsync(browser, id, ct)));
        }
    }

    [Fact]
    public async Task Only_the_first_of_several_edits_of_the_same_version_is_saved()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var id = await TransactionsApi.RecordAsync(browser, account, "1", 1, new DateOnly(2026, 12, 1), ct);

            for (var round = 0; round < 10; round++)
            {
                var version = await TransactionsApi.ReadVersionAsync(browser, id, ct);
                // The first one can leave everything as it is, which still counts as a change.
                var saved = await Task.WhenAll(Enumerable.Range(1, 5).Select(number => TransactionsApi.PutAsync(
                    browser,
                    id,
                    new { accountId = account, amount = number, date = $"2026-12-0{number}", title = $"{number}", timeZone = "UTC" },
                    ct,
                    version)));

                var winner = Assert.Single(Enumerable.Range(1, 5), number => saved[number - 1].StatusCode == HttpStatusCode.NoContent);
                Assert.Equal(4, saved.Count(response => response.StatusCode == HttpStatusCode.Conflict));
                Assert.Equal(
                    (winner, $"2026-12-0{winner}", $"{winner}", null, null),
                    Entered(await TransactionsApi.ReadTransactionAsync(browser, id, ct)));
            }
        }
    }

    [Fact]
    public async Task An_edit_that_waits_for_a_move_to_another_Account_is_rejected()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var other = await TransactionsApi.CreateAccountAsync(browser, ct, name: "Other");
            var id = await TransactionsApi.RecordAsync(browser, account, "Coffee", -350, new DateOnly(2026, 12, 1), ct);
            var version = await TransactionsApi.ReadVersionAsync(browser, id, ct);

            await using var db = await Database.OpenAsync(app, ct);
            await using var moving = await db.Database.BeginTransactionAsync(ct);
            await db.Transactions.Where(t => t.Id == id).ExecuteUpdateAsync(update => update.SetProperty(t => t.AccountId, other), ct);
            var editing = TransactionsApi.PutAsync(
                browser, id, new { accountId = account, amount = -400, date = "2026-12-01", title = "Tea", timeZone = "UTC" }, ct, version);
            await Task.Delay(TimeSpan.FromMilliseconds(500), ct);
            Assert.False(editing.IsCompleted);
            await moving.CommitAsync(ct);
            using var edited = await editing;

            Assert.Equal(HttpStatusCode.Conflict, edited.StatusCode);
            var transaction = await TransactionsApi.ReadTransactionAsync(browser, id, ct);
            Assert.Equal(other, transaction.GetProperty("account").GetProperty("id").GetGuid());
            Assert.Equal((-350, "2026-12-01", "Coffee", null, null), Entered(transaction));
        }
    }

    [Fact]
    public async Task A_transaction_out_of_reach_is_as_unknown_as_one_that_does_not_exist()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, admin) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        var (other, _) = await OtherUser.SignInAsync(app, ct);
        using (admin)
        using (other)
        {
            var own = await TransactionsApi.CreateAccountAsync(admin, ct);
            var others = await TransactionsApi.CreateAccountAsync(other, ct);
            var othersId = await TransactionsApi.RecordAsync(other, others, "Private", -350, new DateOnly(2026, 12, 1), ct);

            foreach (var id in (Guid[])[othersId, Guid.NewGuid()])
            {
                using var read = await TransactionsApi.GetTransactionAsync(admin, id, ct);
                Assert.Equal(HttpStatusCode.NotFound, read.StatusCode);
                // Invalid input gets no other answer, so that nobody learns what exists.
                foreach (var attempt in (object[])[
                    new { accountId = own, amount = 1, date = "2026-12-01", title = "Intruder", timeZone = "UTC" }, new { }])
                {
                    using var saved = await TransactionsApi.PutAsync(admin, id, attempt, ct);
                    Assert.Equal(HttpStatusCode.NotFound, saved.StatusCode);
                }
            }

            Assert.Equal(
                (-350, "2026-12-01", "Private", null, null),
                Entered(await TransactionsApi.ReadTransactionAsync(other, othersId, ct)));
        }
    }

    [Fact]
    public async Task The_opening_transaction_is_not_an_expense_or_income_to_edit()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct, startingBalance: 500);
            var target = await TransactionsApi.CreateAccountAsync(browser, ct, name: "Other");
            var opening = Assert.Single((await TransactionsApi.ReadAsync(browser, account, ct)).Transactions).GetProperty("id").GetGuid();

            using var read = await TransactionsApi.GetTransactionAsync(browser, opening, ct);
            using var saved = await TransactionsApi.PutAsync(
                browser,
                opening,
                new { accountId = target, amount = 1, date = "2026-12-01", title = "Not opening", timeZone = "UTC" },
                ct);

            Assert.Equal(HttpStatusCode.NotFound, read.StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, saved.StatusCode);
            Assert.Equal(500, await ReadBalanceAsync(browser, account, ct));
            Assert.Empty((await TransactionsApi.ReadAsync(browser, target, ct)).Transactions);
        }
    }

    [Fact]
    public async Task A_transaction_can_be_moved_to_another_Account_and_then_counts_there()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var from = await TransactionsApi.CreateAccountAsync(browser, ct, startingBalance: 10_000);
            var to = await TransactionsApi.CreateAccountAsync(browser, ct, startingBalance: 500, name: "Other");
            var id = await TransactionsApi.RecordAsync(
                browser, from, "Coffee", -350, new DateOnly(2026, 12, 1), ct, acceptBeforeStart: true);

            using var moved = await TransactionsApi.PutAsync(
                browser,
                id,
                new { accountId = to, amount = -400, date = "2026-12-02", title = "Tea", timeZone = "UTC", acceptBeforeStart = true },
                ct);

            Assert.Equal(HttpStatusCode.NoContent, moved.StatusCode);
            var transaction = await TransactionsApi.ReadTransactionAsync(browser, id, ct);
            Assert.Equal(to, transaction.GetProperty("account").GetProperty("id").GetGuid());
            Assert.Equal((-400, "2026-12-02", "Tea", null, null), Entered(transaction));

            // Only their opening transactions have no title.
            Assert.Equal([null], await ReadTitlesAsync(from));
            Assert.Equal(10_000, await ReadBalanceAsync(browser, from, ct));
            Assert.Equal(["Tea", null], (await ReadTitlesAsync(to)).OrderDescending());
            Assert.Equal(100, await ReadBalanceAsync(browser, to, ct));
        }

        async Task<IEnumerable<string?>> ReadTitlesAsync(Guid account) =>
            (await TransactionsApi.ReadAsync(browser, account, ct)).Transactions.Select(row => row.GetProperty("title").GetString());
    }

    [Fact]
    public async Task A_transaction_stays_in_its_Workspace_and_currency_and_its_User_learns_nothing_about_others_Accounts()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        var (other, _) = await OtherUser.SignInAsync(app, ct);
        using (browser)
        using (other)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var id = await TransactionsApi.RecordAsync(browser, account, "Coffee", -350, new DateOnly(2026, 12, 1), ct);
            var others = await TransactionsApi.CreateAccountAsync(other, ct);
            var (inYen, inBusiness) = await AddUnsuitableAccountsAsync(app, account, ct);

            foreach (var (target, code) in (ValueTuple<Guid, string>[])[
                (others, "account.unknown"),
                (Guid.NewGuid(), "account.unknown"),
                (inYen, "account.otherCurrency"),
                (inBusiness, "account.otherWorkspace")])
            {
                // Along with everything else that is wrong.
                using var response = await TransactionsApi.PutAsync(
                    browser, id, new { accountId = target, amount = 0, date = "2026-12-01", title = "Moved", timeZone = "UTC" }, ct);

                Assert.Equal(
                    [$"#/accountId {code} {{}}", "#/amount amount.zero {}"], await InputErrors.ReadAsync(response, ct));
            }

            using var valid = await TransactionsApi.PutAsync(
                browser, id, new { accountId = others, amount = 1, date = "2026-12-01", title = "Moved", timeZone = "UTC" }, ct);
            Assert.Equal(["#/accountId account.unknown {}"], await InputErrors.ReadAsync(valid, ct));
            Assert.Equal(-350, await ReadBalanceAsync(browser, account, ct));
            Assert.Empty((await TransactionsApi.ReadAsync(other, others, ct)).Transactions);
        }
    }

    /// <summary>
    /// An Account in another currency, and one in another Workspace of the same User. No endpoint can create either yet.
    /// </summary>
    private static async Task<(Guid InYen, Guid InBusiness)> AddUnsuitableAccountsAsync(
        DistributedApplication app, Guid accountId, CancellationToken ct)
    {
        await using var db = await Database.OpenAsync(app, ct);
        var workspaceId = (await db.Accounts.SingleAsync(account => account.Id == accountId, ct)).WorkspaceId;
        var workspace = await db.Workspaces.Include(workspace => workspace.Members).SingleAsync(w => w.Id == workspaceId, ct);
        var business = new Workspace { Members = { new WorkspaceMember { UserId = Assert.Single(workspace.Members).UserId } } };
        db.Add(business);
        await db.SaveChangesAsync(ct);
        var inYen = new Account { WorkspaceId = workspaceId, Name = "Yen", Type = AccountType.Cash, Currency = "JPY" };
        var inBusiness = new Account { WorkspaceId = business.Id, Name = "Business", Type = AccountType.Cash, Currency = "EUR" };
        db.AddRange(inYen, inBusiness);
        await db.SaveChangesAsync(ct);
        return (inYen.Id, inBusiness.Id);
    }

    private static (long Amount, string? Date, string? Title, string? Payee, string? Description) Entered(JsonElement transaction) => (
        transaction.GetProperty("amount").GetInt64(),
        transaction.GetProperty("date").GetString(),
        transaction.GetProperty("title").GetString(),
        transaction.GetProperty("payee").GetString(),
        transaction.GetProperty("description").GetString());

    private static async Task<long> ReadBalanceAsync(HttpClient browser, Guid account, CancellationToken ct) =>
        (await TransactionsApi.ReadAsync(browser, account, ct)).Account.GetProperty("balance").GetInt64();
}
