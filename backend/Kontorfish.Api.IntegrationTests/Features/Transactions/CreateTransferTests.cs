using System.Text.Json;
using Kontorfish.Api.Common.Workspaces;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Authentication;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.IntegrationTests.Features.Transactions;

public sealed class CreateTransferTests(SharedApp sharedApp)
{
    [Fact]
    public async Task Picking_another_Account_records_an_opposite_transaction_there()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var checking = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
            var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);
            using var response = await TransactionsApi.PostAsync(
                browser,
                checking,
                new
                {
                    amount = -20_000,
                    date = "2026-12-01",
                    title = " Savings plan ",
                    payeeName = " ",
                    description = "For the holidays",
                    otherAccountId = savings,
                    timeZone = "UTC",
                },
                ct);
            Assert.Equal(HttpStatusCode.Created, response.StatusCode);
            var id = (await response.Content.ReadFromJsonAsync<JsonElement>(ct)).GetProperty("id").GetGuid();

            var from = await AssertOnlySideAsync(browser, checking, -20_000, savings, "Savings", ct);
            var to = await AssertOnlySideAsync(browser, savings, 20_000, checking, "Checking", ct);

            Assert.Equal(id, from);
            Assert.NotEqual(from, to);
        }
    }

    [Fact]
    public async Task A_payee_with_the_name_of_an_Account_is_a_payee_when_entered_and_when_edited()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var checking = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
            var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);
            using var created = await TransactionsApi.PostAsync(
                browser, checking, new { amount = -350, date = "2026-12-01", title = "Coffee", payeeName = "Savings", timeZone = "UTC" }, ct);
            Assert.Equal(HttpStatusCode.Created, created.StatusCode);
            var id = (await created.Content.ReadFromJsonAsync<JsonElement>(ct)).GetProperty("id").GetGuid();
            await AssertPayeeAsync();

            using var edited = await TransactionsApi.PutAsync(
                browser,
                id,
                new { accountId = checking, amount = -400, date = "2026-12-01", title = "Tea", payeeName = "Savings", timeZone = "UTC" },
                ct);
            Assert.Equal(HttpStatusCode.NoContent, edited.StatusCode);
            await AssertPayeeAsync();

            async Task AssertPayeeAsync()
            {
                var read = await TransactionsApi.ReadTransactionAsync(browser, id, ct);
                Assert.Equal("Savings", PayeesApi.NameIn(read));
                Assert.Equal(JsonValueKind.Null, read.GetProperty("otherAccount").ValueKind);
                Assert.Empty((await TransfersApi.ReadAsync(browser, savings, ct)).Transactions);
            }
        }
    }

    [Fact]
    public async Task Income_comes_from_the_other_Account_and_an_upcoming_transfer_counts_only_as_projected_in_both()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var checking = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
            var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);

            await TransfersApi.RecordAsync(browser, checking, savings, 5_000, ct, TransactionsApi.Today.AddDays(2));

            foreach (var (account, projected, other) in (ValueTuple<Guid, long, Guid>[])[(checking, 5_000, savings), (savings, -5_000, checking)])
            {
                var page = await TransactionsApi.ReadPageAsync(browser, account, "UTC", ct);
                Assert.Equal(0, page.GetProperty("account").GetProperty("balance").GetInt64());
                Assert.Equal(projected, page.GetProperty("account").GetProperty("projectedBalance").GetInt64());
                Assert.Empty(page.GetProperty("transactions").EnumerateArray());
                var side = Assert.Single(page.GetProperty("upcoming").EnumerateArray());
                Assert.Equal(other, side.GetProperty("otherAccount").GetProperty("id").GetGuid());
            }
        }
    }

    [Fact]
    public async Task Every_part_of_a_list_names_the_other_Account_and_keeps_its_order()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var checking = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
            var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);
            var day = new DateOnly(2026, 12, 1);
            for (var i = 0; i < 52; i++)
            {
                if (i % 2 == 0)
                {
                    await TransactionsApi.RecordAsync(browser, checking, "Coffee", -i - 1, day.AddDays(-i), ct);
                }
                else
                {
                    await TransfersApi.RecordAsync(browser, checking, savings, -i - 1, ct, day.AddDays(-i));
                }
            }

            var first = await TransactionsApi.ReadPageAsync(browser, checking, "UTC", ct);
            var second = await TransactionsApi.ReadMoreAsync(
                browser, checking, first.GetProperty("moreTransactions").GetString()!, ct);

            List<JsonElement> listed =
                [.. first.GetProperty("transactions").EnumerateArray(), .. second.GetProperty("transactions").EnumerateArray()];
            Assert.Equal(Enumerable.Range(1, 52).Select(i => -(long)i), listed.Select(t => t.GetProperty("amount").GetInt64()));
            Assert.Equal(
                Enumerable.Range(0, 52).Select(i => i % 2 == 0 ? null : "Savings"),
                listed.Select(t => t.GetProperty("otherAccount") is { ValueKind: JsonValueKind.Object } other
                    ? other.GetProperty("name").GetString()
                    : null));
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
            await using (var db = await Database.OpenAsync(app, ct))
            {
                var user = await db.WorkspaceMembers.Where(m => m.WorkspaceId != othersWorkspace).Select(m => m.UserId).SingleAsync(ct);
                db.Add(new WorkspaceMember { WorkspaceId = othersWorkspace, UserId = user });
                await db.SaveChangesAsync(ct);
            }

            await AssertRejectedAsync(others, "otherAccount.otherWorkspace");

            Assert.Empty((await TransfersApi.ReadAsync(browser, checking, ct)).Transactions);
            Assert.Empty((await TransfersApi.ReadAsync(other, others, ct)).Transactions);

            async Task AssertRejectedAsync(Guid otherAccountId, string code)
            {
                using var response = await TransactionsApi.PostAsync(
                    browser,
                    checking,
                    new { amount = 0, date = "2026-12-01", title = "Savings plan", payeeName = "Bank", otherAccountId, timeZone = "UTC" },
                    ct);
                Assert.Equal(
                    ["#/amount amount.zero {}", "#/payeeName payee.withOtherAccount {}", $"#/otherAccountId {code} {{}}"],
                    await InputErrors.ReadAsync(response, ct));
            }
        }
    }

    [Fact]
    public async Task A_transfer_before_the_start_of_either_Account_is_saved_only_once_accepted()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var checking = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
            var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);
            await StartAsync(savings, "2026-12-05");
            var transfer = new { amount = -20_000, date = "2026-12-04", title = "Savings plan", otherAccountId = savings, timeZone = "UTC" };
            const string savingsWarning = """#/date date.beforeStart {"start":"2026-12-05","account":"Savings"}""";

            using var warned = await TransactionsApi.PostAsync(browser, checking, transfer, ct);
            Assert.Equal([savingsWarning], await InputErrors.ReadAsync(warned, ct));

            await StartAsync(checking, "2026-12-06");
            using var warnedOfBoth = await TransactionsApi.PostAsync(browser, checking, transfer, ct);
            Assert.Equal(
                ["""#/date date.beforeStart {"start":"2026-12-06","account":"Checking"}""", savingsWarning],
                await InputErrors.ReadAsync(warnedOfBoth, ct));
            Assert.Equal(10_000, (await TransfersApi.ReadAsync(browser, savings, ct)).Balance);

            using var accepted = await TransactionsApi.PostAsync(
                browser,
                checking,
                new { transfer.amount, transfer.date, transfer.title, transfer.otherAccountId, transfer.timeZone, acceptBeforeStart = true },
                ct);
            Assert.Equal(HttpStatusCode.Created, accepted.StatusCode);
            Assert.Equal(-10_000, (await TransfersApi.ReadAsync(browser, checking, ct)).Balance);
            Assert.Equal(30_000, (await TransfersApi.ReadAsync(browser, savings, ct)).Balance);

            async Task StartAsync(Guid account, string date)
            {
                using var added = await TransactionsApi.AddStartingBalanceAsync(
                    browser, account, new { amount = 10_000, date, timeZone = "UTC" }, ct);
                Assert.Equal(HttpStatusCode.Created, added.StatusCode);
            }
        }
    }

    /// <summary>Checks the only transaction of an Account, in its list and on its own, and returns its ID.</summary>
    private static async Task<Guid> AssertOnlySideAsync(
        HttpClient browser, Guid account, long amount, Guid otherAccount, string otherName, CancellationToken ct)
    {
        var (shown, transactions) = await TransactionsApi.ReadAsync(browser, account, ct);
        Assert.Equal(amount, shown.GetProperty("balance").GetInt64());
        var listed = Assert.Single(transactions);
        var id = listed.GetProperty("id").GetGuid();
        var read = await TransactionsApi.ReadTransactionAsync(browser, id, ct);
        Assert.Equal("For the holidays", read.GetProperty("description").GetString());
        foreach (var side in (JsonElement[])[listed, read])
        {
            Assert.Equal(amount, side.GetProperty("amount").GetInt64());
            Assert.Equal("2026-12-01", side.GetProperty("date").GetString());
            Assert.Equal("Savings plan", side.GetProperty("title").GetString());
            Assert.Equal(JsonValueKind.Null, side.GetProperty("payee").ValueKind);
            Assert.Equal(otherAccount, side.GetProperty("otherAccount").GetProperty("id").GetGuid());
            Assert.Equal(otherName, side.GetProperty("otherAccount").GetProperty("name").GetString());
        }

        return id;
    }
}
