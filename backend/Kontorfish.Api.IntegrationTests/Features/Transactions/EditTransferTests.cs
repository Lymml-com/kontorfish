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
            await AssertOtherSideAsync(side, other, "2026-12-01", "Savings plan");
            await AssertOtherSideAsync(other, side, "2026-12-02", "To savings");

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

        async Task AssertOtherSideAsync(Guid id, Guid expectedId, string date, string title)
        {
            var otherSide = (await TransactionsApi.ReadTransactionAsync(browser, id, ct)).GetProperty("otherSide");
            Assert.Equal(expectedId, otherSide.GetProperty("id").GetGuid());
            Assert.Equal(date, otherSide.GetProperty("date").GetString());
            Assert.Equal(title, otherSide.GetProperty("title").GetString());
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
    public async Task Picking_another_Account_moves_the_other_side_there_with_its_date_and_texts()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, savings, side, other) = await TransfersApi.RecordBetweenNewAccountsAsync(browser, ct);
            var visa = await TransfersApi.CreateAccountAsync(browser, "Visa", ct);

            using var edited = await TransfersApi.PutAsync(
                browser, side, Transfer(checking, visa, -700), await TransfersApi.ReadVersionsAsync(browser, side, ct), ct);

            Assert.Equal(HttpStatusCode.NoContent, edited.StatusCode);
            await AssertBalancesAsync(browser, ct, (checking, -700, [side]), (savings, 0, []), (visa, 700, [other]));
            var moved = await TransactionsApi.ReadTransactionAsync(browser, other, ct);
            Assert.Equal("2026-12-01", moved.GetProperty("date").GetString());
            Assert.Equal("Savings plan", moved.GetProperty("title").GetString());
            Assert.Equal("Checking", moved.GetProperty("otherAccount").GetProperty("name").GetString());
        }
    }

    [Fact]
    public async Task The_opened_side_can_be_moved_too_also_together_with_the_other_one()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, savings, side, other) = await TransfersApi.RecordBetweenNewAccountsAsync(browser, ct);
            var visa = await TransfersApi.CreateAccountAsync(browser, "Visa", ct);

            await MoveAsync(visa, savings);
            await AssertBalancesAsync(browser, ct, (checking, 0, []), (savings, 100, [other]), (visa, -100, [side]));

            // Each takes the other's place.
            await MoveAsync(savings, visa);
            await AssertBalancesAsync(browser, ct, (checking, 0, []), (savings, -100, [side]), (visa, 100, [other]));

            async Task MoveAsync(Guid accountId, Guid otherAccountId)
            {
                using var moved = await TransfersApi.PutAsync(
                    browser,
                    side,
                    Transfer(accountId, otherAccountId, -100),
                    await TransfersApi.ReadVersionsAsync(browser, side, ct),
                    ct);
                Assert.Equal(HttpStatusCode.NoContent, moved.StatusCode);
            }
        }
    }

    [Fact]
    public async Task Rejects_Accounts_that_a_transfer_cannot_connect_together_with_other_errors()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, savings, side, other) = await TransfersApi.RecordBetweenNewAccountsAsync(browser, ct);
            var before = await ReadBothAsync(browser, side, other, ct);
            var unknown = Guid.NewGuid();

            await AssertRejectedAsync(checking, checking, null, "#/otherAccountId otherAccount.same {}");
            await AssertRejectedAsync(savings, savings, null, "#/otherAccountId otherAccount.same {}");
            await AssertRejectedAsync(checking, unknown, null, "#/otherAccountId otherAccount.unknown {}");
            await AssertRejectedAsync(unknown, savings, null, "#/accountId account.unknown {}");
            await AssertRejectedAsync(checking, savings, "Bank");

            AssertSame(before, await ReadBothAsync(browser, side, other, ct));

            async Task AssertRejectedAsync(Guid accountId, Guid? otherAccountId, string? payee, params string[] errors)
            {
                using var response = await TransfersApi.PutAsync(
                    browser,
                    side,
                    new { accountId, otherAccountId, payeeName = payee, amount = 0, date = "2026-12-02", title = "Changed", timeZone = "UTC" },
                    await TransfersApi.ReadVersionsAsync(browser, side, ct),
                    ct);
                string[] payeeErrors = payee is null ? [] : ["#/payeeName payee.withOtherAccount {}"];
                Assert.Equal([.. errors, "#/amount amount.zero {}", .. payeeErrors], await InputErrors.ReadAsync(response, ct));
            }
        }
    }

    [Theory]
    [InlineData("Bank")]
    [InlineData(null)]
    public async Task Replacing_the_Account_deletes_the_other_side_once_that_is_accepted(string? payee)
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, savings, side, other) = await TransfersApi.RecordBetweenNewAccountsAsync(browser, ct);
            var before = await ReadBothAsync(browser, side, other, ct);
            var versions = await TransfersApi.ReadVersionsAsync(browser, side, ct);

            using var asked = await TransfersApi.PutAsync(browser, side, Ordinary(checking, payee, accept: false), versions, ct);
            Assert.Equal(
                ["""#/otherAccountId transfer.deletesOtherSide {"account":"Savings"}"""], await InputErrors.ReadAsync(asked, ct));
            AssertSame(before, await ReadBothAsync(browser, side, other, ct));

            using var accepted = await TransfersApi.PutAsync(browser, side, Ordinary(checking, payee, accept: true), versions, ct);
            Assert.Equal(HttpStatusCode.NoContent, accepted.StatusCode);
            await AssertBalancesAsync(browser, ct, (checking, -250, [side]), (savings, 0, []));
            var left = await TransactionsApi.ReadTransactionAsync(browser, side, ct);
            Assert.Equal(payee, PayeesApi.NameIn(left));
            Assert.Equal(JsonValueKind.Null, left.GetProperty("otherAccount").ValueKind);
            Assert.Equal(JsonValueKind.Null, left.GetProperty("otherSide").ValueKind);
            Assert.Equal(JsonValueKind.Null, left.GetProperty("otherVersion").ValueKind);

            // From now on, it is edited like any other expense, with nothing to accept.
            using var again = await TransactionsApi.PutAsync(browser, side, Ordinary(checking, "Shop", accept: false), ct);
            Assert.Equal(HttpStatusCode.NoContent, again.StatusCode);
        }
    }

    [Fact]
    public async Task Of_two_requests_from_opposite_sides_that_delete_the_other_one_only_one_is_saved()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var checking = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
            var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);
            List<Guid> kept = [];
            for (var i = 1; i <= 10; i++)
            {
                var side = await TransfersApi.RecordAsync(browser, checking, savings, -100, ct);
                var other = (await TransfersApi.ReadAsync(browser, savings, ct)).Transactions.Single(
                    id => !kept.Contains(id));
                var versions = await TransfersApi.ReadVersionsAsync(browser, side, ct);

                var responses = await Task.WhenAll(
                    TransfersApi.PutAsync(browser, side, Ordinary(checking, null, accept: true), versions, ct),
                    TransfersApi.PutAsync(
                        browser,
                        other,
                        Ordinary(savings, null, accept: true),
                        (versions.OtherVersion!.Value, versions.Version),
                        ct));

                Assert.Equal(
                    [HttpStatusCode.NoContent, HttpStatusCode.NotFound], responses.Select(response => response.StatusCode).Order());
                kept.Add(responses[0].StatusCode == HttpStatusCode.NoContent ? side : other);
                var left = (await TransfersApi.ReadAsync(browser, checking, ct)).Transactions
                    .Concat((await TransfersApi.ReadAsync(browser, savings, ct)).Transactions);
                Assert.Equal(kept.Order(), left.Order());
            }
        }
    }

    [Fact]
    public async Task Nothing_is_saved_if_the_other_side_cannot_be_deleted()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, _, side, other) = await TransfersApi.RecordBetweenNewAccountsAsync(browser, ct);
            var before = await ReadBothAsync(browser, side, other, ct);
            await using var db = await Database.OpenAsync(app, ct);
            await db.Database.ExecuteSqlAsync(
                $"""CREATE TABLE "OnlyInThisTest" ("Id" uuid REFERENCES "Transactions" ("Id"))""", ct);
            try
            {
                await db.Database.ExecuteSqlAsync($"""INSERT INTO "OnlyInThisTest" VALUES ({other})""", ct);
                using var failed = await TransfersApi.PutAsync(
                    browser,
                    side,
                    Ordinary(checking, "Bank", accept: true),
                    await TransfersApi.ReadVersionsAsync(browser, side, ct),
                    ct);
                Assert.Equal(HttpStatusCode.InternalServerError, failed.StatusCode);
            }
            finally
            {
                await db.Database.ExecuteSqlAsync($"""DROP TABLE "OnlyInThisTest" """, CancellationToken.None);
            }

            AssertSame(before, await ReadBothAsync(browser, side, other, ct));
        }
    }

    [Fact]
    public async Task Moving_a_side_before_the_start_of_its_new_Account_has_to_be_accepted()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, savings, side, other) = await TransfersApi.RecordBetweenNewAccountsAsync(browser, ct);
            var visa = await CreateStartedAsync("Visa", "2026-12-02");
            var cash = await CreateStartedAsync("Cash", "2026-12-03");
            const string visaWarning = """#/date date.beforeStart {"start":"2026-12-02","account":"Visa"}""";
            const string cashWarning = """#/date date.beforeStart {"start":"2026-12-03","account":"Cash"}""";

            // This side is dated 2026-12-02 from now on, but the other one stays on 2026-12-01.
            await AssertWarnedAsync(checking, visa, visaWarning);
            await AssertWarnedAsync(visa, savings);
            await AssertWarnedAsync(cash, savings, cashWarning);
            await AssertWarnedAsync(cash, visa, cashWarning, visaWarning);

            async Task<Guid> CreateStartedAsync(string name, string date)
            {
                var id = await TransfersApi.CreateAccountAsync(browser, name, ct);
                using var added = await TransactionsApi.AddStartingBalanceAsync(
                    browser, id, new { amount = 10_000, date, timeZone = "UTC" }, ct);
                Assert.Equal(HttpStatusCode.Created, added.StatusCode);
                return id;
            }

            async Task AssertWarnedAsync(Guid accountId, Guid otherAccountId, params string[] warnings)
            {
                var before = await ReadBothAsync(browser, side, other, ct);
                using var response = await PutAsync(accept: false);
                if (warnings.Length == 0)
                {
                    Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
                }
                else
                {
                    Assert.Equal(warnings, await InputErrors.ReadAsync(response, ct));
                    AssertSame(before, await ReadBothAsync(browser, side, other, ct));
                    using var accepted = await PutAsync(accept: true);
                    Assert.Equal(HttpStatusCode.NoContent, accepted.StatusCode);
                }

                // Back to where it was.
                using var reset = await TransfersApi.PutAsync(
                    browser, side, Transfer(checking, savings, -100), await TransfersApi.ReadVersionsAsync(browser, side, ct), ct);
                Assert.Equal(HttpStatusCode.NoContent, reset.StatusCode);

                async Task<HttpResponseMessage> PutAsync(bool accept) => await TransfersApi.PutAsync(
                    browser,
                    side,
                    new
                    {
                        accountId,
                        otherAccountId,
                        amount = -100,
                        date = "2026-12-02",
                        title = "Moved",
                        timeZone = "UTC",
                        acceptBeforeStart = accept,
                    },
                    await TransfersApi.ReadVersionsAsync(browser, side, ct),
                    ct);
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

    /// <summary>What replaces a transfer if the User removes the other Account.</summary>
    private static object Ordinary(Guid accountId, string? payee, bool accept) =>
        new
        {
            accountId,
            payeeName = payee,
            amount = -250,
            date = "2026-12-02",
            title = "Changed",
            timeZone = "UTC",
            acceptOtherSideDeletion = accept,
        };

    private static async Task AssertBalancesAsync(
        HttpClient browser, CancellationToken ct, params (Guid Account, long Balance, Guid[] Transactions)[] expected)
    {
        foreach (var (account, balance, transactions) in expected)
        {
            var read = await TransfersApi.ReadAsync(browser, account, ct);
            Assert.Equal(balance, read.Balance);
            Assert.Equal(transactions, read.Transactions);
        }
    }

    private static async Task<JsonElement[]> ReadBothAsync(HttpClient browser, Guid side, Guid other, CancellationToken ct) =>
        [await TransactionsApi.ReadTransactionAsync(browser, side, ct), await TransactionsApi.ReadTransactionAsync(browser, other, ct)];

    private static void AssertSame(JsonElement[] expected, JsonElement[] actual) =>
        Assert.All(expected.Zip(actual), sides => Assert.True(JsonElement.DeepEquals(sides.First, sides.Second)));
}
