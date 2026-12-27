using System.Text.Json;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.IntegrationTests.Features.Transactions;

public sealed class EditTransferTests(SharedApp sharedApp)
{
    [Fact]
    public async Task Editing_either_side_changes_the_amount_of_both_and_only_its_own_date_and_texts()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, savings, side, other) = await TransfersApi.RecordBetweenNewAccountsAsync(browser, ct);

            await EditAsync(side, checking, savings, -250, "2026-12-02", "To savings", "Sent");
            await AssertSideAsync(side, -250, "2026-12-02", "To savings", "Sent", "Savings");
            await AssertSideAsync(other, 250, "2026-12-01", "Savings plan", null, "Checking");

            // The other way around, which also reverses the direction.
            await EditAsync(other, savings, checking, -300, "2026-12-03", "Back again", "Received");
            await AssertSideAsync(side, 300, "2026-12-02", "To savings", "Sent", "Savings");
            await AssertSideAsync(other, -300, "2026-12-03", "Back again", "Received", "Checking");
            Assert.Equal(300, (await TransfersApi.ReadAsync(browser, checking, ct)).Balance);
            Assert.Equal(-300, (await TransfersApi.ReadAsync(browser, savings, ct)).Balance);
        }

        async Task EditAsync(
            Guid id, Guid accountId, Guid otherAccountId, long amount, string date, string title, string description)
        {
            using var edited = await TransfersApi.PutAsync(
                browser,
                id,
                new { accountId, otherAccountId, amount, date, title, description, timeZone = "UTC" },
                await TransfersApi.ReadVersionsAsync(browser, id, ct),
                ct);
            Assert.Equal(HttpStatusCode.NoContent, edited.StatusCode);
        }

        async Task AssertSideAsync(Guid id, long amount, string date, string title, string? description, string otherAccount)
        {
            var read = await TransactionsApi.ReadTransactionAsync(browser, id, ct);
            Assert.Equal(amount, read.GetProperty("amount").GetInt64());
            Assert.Equal(date, read.GetProperty("date").GetString());
            Assert.Equal(title, read.GetProperty("title").GetString());
            Assert.Equal(description, read.GetProperty("description").GetString());
            Assert.Equal(otherAccount, read.GetProperty("otherAccount").GetProperty("name").GetString());
        }
    }

    [Fact]
    public async Task An_edit_is_rejected_before_its_input_if_either_side_has_changed_since_it_was_read()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, savings, side, other) = await TransfersApi.RecordBetweenNewAccountsAsync(browser, ct);
            foreach (var (id, account, otherAccount) in
                (ValueTuple<Guid, Guid, Guid>[])[(side, checking, savings), (other, savings, checking)])
            {
                var outdated = await TransfersApi.ReadVersionsAsync(browser, side, ct);
                using var edited = await TransfersApi.PutAsync(
                    browser, id, Transfer(account, otherAccount, 5), await TransfersApi.ReadVersionsAsync(browser, id, ct), ct);
                Assert.Equal(HttpStatusCode.NoContent, edited.StatusCode);
                await AssertRejectedAsync(outdated);
            }

            // Who doesn't know that it is a transfer hasn't seen that this changes the other side.
            var current = await TransfersApi.ReadVersionsAsync(browser, side, ct);
            await AssertRejectedAsync((current.Version, null));

            async Task AssertRejectedAsync((uint, uint?) versions)
            {
                var before = await ReadBothAsync(browser, side, other, ct);
                foreach (var amount in (long[])[0, 700])
                {
                    using var rejected = await TransfersApi.PutAsync(
                        browser, side, Transfer(checking, savings, amount), versions, ct);
                    Assert.Equal(HttpStatusCode.Conflict, rejected.StatusCode);
                }

                AssertSame(before, await ReadBothAsync(browser, side, other, ct));
            }
        }
    }

    [Fact]
    public async Task Of_two_edits_from_opposite_sides_at_the_same_time_one_is_saved_and_the_other_rejected()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, savings, side, other) = await TransfersApi.RecordBetweenNewAccountsAsync(browser, ct);
            for (var i = 1; i <= 20; i++)
            {
                var versions = await TransfersApi.ReadVersionsAsync(browser, side, ct);

                var responses = await Task.WhenAll(
                    TransfersApi.PutAsync(browser, side, Transfer(checking, savings, 1_000 + i), versions, ct),
                    TransfersApi.PutAsync(
                        browser, other, Transfer(savings, checking, 2_000 + i), (versions.OtherVersion!.Value, versions.Version), ct));

                Assert.Equal(
                    [HttpStatusCode.NoContent, HttpStatusCode.Conflict], responses.Select(response => response.StatusCode).Order());
                var saved = responses[0].StatusCode == HttpStatusCode.NoContent ? 1_000 + i : -2_000 - i;
                Assert.Equal(saved, (await TransfersApi.ReadAsync(browser, checking, ct)).Balance);
                Assert.Equal(-saved, (await TransfersApi.ReadAsync(browser, savings, ct)).Balance);
            }
        }
    }

    [Fact]
    public async Task An_edit_that_waits_for_a_change_to_the_other_side_is_rejected()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, savings, side, other) = await TransfersApi.RecordBetweenNewAccountsAsync(browser, ct);
            var versions = await TransfersApi.ReadVersionsAsync(browser, side, ct);

            await using var db = await Database.OpenAsync(app, ct);
            await using var changing = await db.Database.BeginTransactionAsync(ct);
            await db.Transactions.Where(t => t.Id == other)
                .ExecuteUpdateAsync(update => update.SetProperty(t => t.Title, "Holidays"), ct);
            var editing = TransfersApi.PutAsync(browser, side, Transfer(checking, savings, 700), versions, ct);
            await Task.Delay(TimeSpan.FromMilliseconds(500), ct);
            Assert.False(editing.IsCompleted);
            await changing.CommitAsync(ct);
            using var edited = await editing;

            Assert.Equal(HttpStatusCode.Conflict, edited.StatusCode);
            Assert.Equal(-100, (await TransfersApi.ReadAsync(browser, checking, ct)).Balance);
            Assert.Equal(100, (await TransfersApi.ReadAsync(browser, savings, ct)).Balance);
        }
    }

    [Fact]
    public async Task Neither_side_is_saved_if_the_other_one_cannot_be()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, savings, side, other) = await TransfersApi.RecordBetweenNewAccountsAsync(browser, ct);
            var before = await ReadBothAsync(browser, side, other, ct);
            await using var db = await Database.OpenAsync(app, ct);
            await db.Database.ExecuteSqlAsync(
                $"""ALTER TABLE "Transactions" ADD CONSTRAINT "OnlyInThisTest" CHECK ("Amount" <> 700)""", ct);
            try
            {
                foreach (var (id, account, otherAccount, amount) in
                    (ValueTuple<Guid, Guid, Guid, long>[])[(side, checking, savings, -700), (other, savings, checking, 700)])
                {
                    using var failed = await TransfersApi.PutAsync(
                        browser,
                        id,
                        Transfer(account, otherAccount, amount),
                        await TransfersApi.ReadVersionsAsync(browser, id, ct),
                        ct);
                    Assert.Equal(HttpStatusCode.InternalServerError, failed.StatusCode);
                }
            }
            finally
            {
                await db.Database.ExecuteSqlAsync(
                    $"""ALTER TABLE "Transactions" DROP CONSTRAINT "OnlyInThisTest" """, CancellationToken.None);
            }

            AssertSame(before, await ReadBothAsync(browser, side, other, ct));
        }
    }

    [Fact]
    public async Task The_Accounts_of_a_transfer_cannot_be_changed_yet_nor_an_expense_become_one()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, savings, side, other) = await TransfersApi.RecordBetweenNewAccountsAsync(browser, ct);
            var visa = await TransfersApi.CreateAccountAsync(browser, "Visa", ct);
            var before = await ReadBothAsync(browser, side, other, ct);
            const string own = "#/accountId transfer.accountsNotEditable {}";
            const string others = "#/otherAccountId transfer.accountsNotEditable {}";

            await AssertRejectedAsync(visa, savings, null, own);
            await AssertRejectedAsync(checking, visa, null, others);
            await AssertRejectedAsync(checking, null, null, others);
            await AssertRejectedAsync(checking, null, "Bank", others);
            await AssertRejectedAsync(savings, checking, null, own, others);
            await AssertRejectedAsync(checking, savings, "Bank", "#/payee payee.withOtherAccount {}");

            AssertSame(before, await ReadBothAsync(browser, side, other, ct));

            var coffee = await TransactionsApi.RecordAsync(browser, checking, "Coffee", -350, new DateOnly(2026, 12, 1), ct);
            using var rejected = await TransactionsApi.PutAsync(browser, coffee, Transfer(checking, savings, -350), ct);
            Assert.Equal([others], await InputErrors.ReadAsync(rejected, ct));

            async Task AssertRejectedAsync(Guid accountId, Guid? otherAccountId, string? payee, params string[] errors)
            {
                using var response = await TransfersApi.PutAsync(
                    browser,
                    side,
                    new { accountId, otherAccountId, payee, amount = 0, date = "2026-12-02", title = "Changed", timeZone = "UTC" },
                    await TransfersApi.ReadVersionsAsync(browser, side, ct),
                    ct);
                Assert.Equal([.. errors, "#/amount amount.zero {}"], await InputErrors.ReadAsync(response, ct));
            }
        }
    }

    [Fact]
    public async Task Only_a_new_date_before_the_start_of_the_opened_side_has_to_be_accepted()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, savings, side, other) = await TransfersApi.RecordBetweenNewAccountsAsync(browser, ct);
            foreach (var account in (Guid[])[checking, savings])
            {
                using var added = await TransactionsApi.AddStartingBalanceAsync(
                    browser, account, new { amount = 10_000, date = "2026-11-20", timeZone = "UTC" }, ct);
                Assert.Equal(HttpStatusCode.Created, added.StatusCode);
            }

            using var warned = await EditAsync(other, savings, checking, "2026-11-19", accept: false);
            Assert.Equal(
                ["""#/date date.beforeStart {"start":"2026-11-20","account":"Savings"}"""], await InputErrors.ReadAsync(warned, ct));
            using var accepted = await EditAsync(other, savings, checking, "2026-11-19", accept: true);
            Assert.Equal(HttpStatusCode.NoContent, accepted.StatusCode);

            // Neither the date that was accepted nor the other side's is asked about again.
            using var again = await EditAsync(other, savings, checking, "2026-11-19", accept: false);
            using var opposite = await EditAsync(side, checking, savings, "2026-11-20", accept: false);
            Assert.All([again, opposite], response => Assert.Equal(HttpStatusCode.NoContent, response.StatusCode));

            async Task<HttpResponseMessage> EditAsync(Guid id, Guid accountId, Guid otherAccountId, string date, bool accept) =>
                await TransfersApi.PutAsync(
                    browser,
                    id,
                    new { accountId, otherAccountId, amount = 100, date, title = "Early", acceptBeforeStart = accept, timeZone = "UTC" },
                    await TransfersApi.ReadVersionsAsync(browser, id, ct),
                    ct);
        }
    }

    private static object Transfer(Guid accountId, Guid otherAccountId, long amount) =>
        new { accountId, otherAccountId, amount, date = "2026-12-02", title = "Changed", timeZone = "UTC" };

    private static async Task<JsonElement[]> ReadBothAsync(HttpClient browser, Guid side, Guid other, CancellationToken ct) =>
        [await TransactionsApi.ReadTransactionAsync(browser, side, ct), await TransactionsApi.ReadTransactionAsync(browser, other, ct)];

    private static void AssertSame(JsonElement[] expected, JsonElement[] actual) =>
        Assert.All(expected.Zip(actual), sides => Assert.True(JsonElement.DeepEquals(sides.First, sides.Second)));
}
