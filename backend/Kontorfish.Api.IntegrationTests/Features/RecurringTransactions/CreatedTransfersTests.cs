using System.Text.Json;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Transactions;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.IntegrationTests.Features.RecurringTransactions;

/// <summary>Transactions that a recurring one created and that a User has turned into transfers.</summary>
public sealed class CreatedTransfersTests(SharedApp sharedApp)
{
    [Fact]
    public async Task Both_sides_of_a_transfer_show_the_rule_and_outlive_it()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, savings, rule, side, other) = await SetUpTransferAsync(browser, ct);

            Assert.Equal(rule, RuleIdOf(await TransactionsApi.ReadTransactionAsync(browser, side, ct)));
            Assert.Equal(rule, RuleIdOf(await TransactionsApi.ReadTransactionAsync(browser, other, ct)));
            Assert.Equal(rule, await ReadListedRuleAsync(browser, checking, ct));
            Assert.Equal(rule, await ReadListedRuleAsync(browser, savings, ct));

            using var deleted = await RecurringTransactionsApi.DeleteAsync(browser, rule, ct);

            Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
            Assert.Equal((-5_000, 5_000), await ReadBalancesAsync(browser, checking, savings, ct));
            Assert.Null(RuleIdOf(await TransactionsApi.ReadTransactionAsync(browser, side, ct)));
            Assert.Null(RuleIdOf(await TransactionsApi.ReadTransactionAsync(browser, other, ct)));
            Assert.Null(await ReadListedRuleAsync(browser, checking, ct));
            Assert.Null(await ReadListedRuleAsync(browser, savings, ct));
            Assert.Equal("Savings", OtherAccountOf(await TransactionsApi.ReadTransactionAsync(browser, side, ct)));
            Assert.Equal("Checking", OtherAccountOf(await TransactionsApi.ReadTransactionAsync(browser, other, ct)));
        }
    }

    [Fact]
    public async Task All_changes_the_amount_and_texts_of_both_sides()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, savings, rule, side, other) = await SetUpTransferAsync(browser, ct);
            // Another transfer into the same Account, which has nothing to do with the rule.
            var unrelated = await TransfersApi.RecordAsync(browser, checking, savings, -100, ct);

            await SaveAsync(browser, rule, Rule(checking, -6_000, "Holidays", "Bank", "Every week"), ct);

            var created = await TransactionsApi.ReadTransactionAsync(browser, side, ct);
            Assert.Equal((-6_000, "Holidays", "Every week"), ReadFields(created));
            Assert.Equal(JsonValueKind.Null, created.GetProperty("payee").ValueKind);
            Assert.Equal("Savings", OtherAccountOf(created));
            Assert.Equal((6_000, "Holidays", "Every week"), ReadFields(await TransactionsApi.ReadTransactionAsync(browser, other, ct)));
            Assert.Equal(
                (-100, "Savings plan", null), ReadFields(await TransactionsApi.ReadTransactionAsync(browser, unrelated, ct)));
            Assert.Equal((-6_100, 6_100), await ReadBalancesAsync(browser, checking, savings, ct));
        }
    }

    [Theory]
    [InlineData("Holidays", null, "Holidays", "Theirs")]
    [InlineData("Plan", "Every week", "From checking", "Every week")]
    public async Task All_overwrites_only_the_text_that_changes_in_what_was_corrected_on_the_other_side(
        string title, string? description, string expectedTitle, string expectedDescription)
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, savings, rule, side, other) = await SetUpTransferAsync(browser, ct);
            await CorrectAsync(browser, side, checking, savings, -5_000, "To savings", "Mine", ct);
            await CorrectAsync(browser, other, savings, checking, 5_000, "From checking", "Theirs", ct);

            await SaveAsync(browser, rule, Rule(checking, -5_000, title, description: description), ct);

            Assert.Equal(
                (-5_000, title == "Plan" ? "To savings" : title, description ?? "Mine"),
                ReadFields(await TransactionsApi.ReadTransactionAsync(browser, side, ct)));
            Assert.Equal(
                (5_000, expectedTitle, expectedDescription),
                ReadFields(await TransactionsApi.ReadTransactionAsync(browser, other, ct)));
        }
    }

    [Fact]
    public async Task Only_future_ones_changes_neither_side()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, _, rule, side, other) = await SetUpTransferAsync(browser, ct);
            var before = await TransfersApi.ReadVersionsAsync(browser, side, ct);

            await SaveAsync(
                browser, rule, Rule(checking, -6_000, "Holidays", description: "Every week", applyTo: "future"), ct);

            Assert.Equal(before, await TransfersApi.ReadVersionsAsync(browser, side, ct));
            Assert.Equal((5_000, "Plan", null), ReadFields(await TransactionsApi.ReadTransactionAsync(browser, other, ct)));
        }
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task What_remains_of_an_ended_transfer_belongs_to_the_rule_only_on_the_created_side(bool fromCreatedSide)
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, savings, rule, side, other) = await SetUpTransferAsync(browser, ct);
            var (kept, account, amount) = fromCreatedSide ? (side, checking, -5_000) : (other, savings, 5_000);
            var versions = await TransfersApi.ReadVersionsAsync(browser, kept, ct);
            using var ended = await TransfersApi.PutAsync(browser, kept, Ended(account, amount), versions, ct);
            Assert.Equal(HttpStatusCode.NoContent, ended.StatusCode);

            await SaveAsync(browser, rule, Rule(checking, -6_000, "Holidays"), ct);

            var remaining = await TransactionsApi.ReadTransactionAsync(browser, kept, ct);
            Guid? expectedRule = fromCreatedSide ? rule : null;
            Assert.Equal(expectedRule, RuleIdOf(remaining));
            Assert.Equal(expectedRule, await ReadListedRuleAsync(browser, account, ct));
            Assert.Equal(fromCreatedSide ? (-6_000, "Holidays", null) : (5_000, "Plan", null), ReadFields(remaining));
        }
    }

    [Fact]
    public async Task All_with_the_opposite_sign_reverses_both_sides()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, savings, rule, side, other) = await SetUpTransferAsync(browser, ct);

            await SaveAsync(browser, rule, Rule(checking, 6_000, "Plan"), ct);

            Assert.Equal((6_000, "Plan", null), ReadFields(await TransactionsApi.ReadTransactionAsync(browser, side, ct)));
            Assert.Equal((-6_000, "Plan", null), ReadFields(await TransactionsApi.ReadTransactionAsync(browser, other, ct)));
            Assert.Equal((6_000, -6_000), await ReadBalancesAsync(browser, checking, savings, ct));
        }
    }

    [Theory]
    [InlineData("Holidays", null, true)]
    [InlineData("Holidays", null, false)]
    [InlineData("Plan", "Every week", true)]
    [InlineData("Plan", "Every week", false)]
    public async Task New_texts_for_all_make_a_form_that_was_opened_on_either_side_outdated(
        string title, string? description, bool openedOnOther)
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, savings, rule, side, other) = await SetUpTransferAsync(browser, ct);
            var opened = await TransfersApi.ReadVersionsAsync(browser, side, ct);

            await SaveAsync(browser, rule, Rule(checking, -5_000, title, description: description), ct);

            var current = await TransfersApi.ReadVersionsAsync(browser, side, ct);
            Assert.NotEqual(opened.Version, current.Version);
            Assert.NotEqual(opened.OtherVersion, current.OtherVersion);
            using var outdated = openedOnOther
                ? await TransfersApi.PutAsync(
                    browser, other, Transfer(savings, checking, 1), (opened.OtherVersion!.Value, opened.Version), ct)
                : await TransfersApi.PutAsync(browser, side, Transfer(checking, savings, -1), opened, ct);
            Assert.Equal(HttpStatusCode.Conflict, outdated.StatusCode);
        }
    }

    [Fact]
    public async Task A_new_payee_for_all_leaves_transfers_untouched()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, _, rule, side, other) = await SetUpTransferAsync(browser, ct);
            var before = await TransfersApi.ReadVersionsAsync(browser, side, ct);

            await SaveAsync(browser, rule, Rule(checking, -5_000, "Plan", "Bank"), ct);

            Assert.Equal(before, await TransfersApi.ReadVersionsAsync(browser, side, ct));
            Assert.Equal("Checking", OtherAccountOf(await TransactionsApi.ReadTransactionAsync(browser, other, ct)));
        }
    }

    [Fact]
    public async Task Changing_all_at_the_same_time_as_either_side_keeps_them_opposite()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var checking = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
            var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);
            var rule = await SetUpAsync(browser, checking, ct);
            await AddMissedAsync(app, rule, 40, ct);
            var ids = (await TransfersApi.ReadAsync(browser, checking, ct)).Transactions;

            for (var i = 0; i < ids.Count; i += 4)
            {
                var others = new Guid[2];
                for (var j = 0; j < 2; j++)
                {
                    await TurnIntoTransferAsync(browser, ids[i + j], checking, savings, ct);
                    others[j] = await ReadOtherSideAsync(app, ids[i + j], ct);
                }

                var versions = await TransfersApi.ReadVersionsAsync(browser, others[0], ct);
                var deleted = await TransfersApi.ReadVersionsAsync(browser, others[1], ct);
                var expense = await TransactionsApi.ReadVersionAsync(browser, ids[i + 2], ct);
                var responses = await Task.WhenAll(
                    RecurringTransactionsApi.PutAsync(browser, rule, Rule(checking, -6_000 - i, $"Plan {i}", description: $"From {i}"), ct),
                    TransfersApi.PutAsync(browser, others[0], Transfer(savings, checking, 7_000 + i), versions, ct),
                    TransfersApi.DeleteAsync(browser, others[1], deleted, ct),
                    TransactionsApi.PutAsync(browser, ids[i + 2], Transfer(checking, savings, -8_000 - i), ct, expense));

                Assert.Equal(HttpStatusCode.NoContent, responses[0].StatusCode);
                Assert.All(
                    responses,
                    response => Assert.True(response.StatusCode is HttpStatusCode.NoContent or HttpStatusCode.Conflict, $"{response}"));
                await using var db = await Database.OpenAsync(app, ct);
                Assert.All(
                    await db.Transactions
                        .Where(t => t.RecurringTransactionId == rule && t.OtherSideId != null)
                        .Join(db.Transactions, t => t.OtherSideId, o => o.Id, (t, o) => new { t.Amount, Other = o.Amount })
                        .ToListAsync(ct),
                    sides => Assert.Equal(-sides.Amount, sides.Other));
            }
        }
    }

    [Fact]
    public async Task Changing_all_at_the_same_time_as_moving_or_ending_transfers_leaves_no_half_of_one()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var checking = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
            var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);
            var visa = await TransfersApi.CreateAccountAsync(browser, "Visa", ct);
            var rule = await SetUpAsync(browser, checking, ct);
            await AddMissedAsync(app, rule, 30, ct);
            var ids = (await TransfersApi.ReadAsync(browser, checking, ct)).Transactions;
            // What an ended transfer leaves in the other Account if it was opened there.
            HashSet<Guid> left = [];

            for (var i = 0; i < ids.Count; i += 3)
            {
                var versions = new (uint, uint?)[3];
                for (var j = 0; j < 3; j++)
                {
                    await TurnIntoTransferAsync(browser, ids[i + j], checking, savings, ct);
                    versions[j] = await TransfersApi.ReadVersionsAsync(browser, ids[i + j], ct);
                }

                var other = await ReadOtherSideAsync(app, ids[i + 2], ct);
                var responses = await Task.WhenAll(
                    RecurringTransactionsApi.PutAsync(browser, rule, Rule(checking, -6_000 - i, $"Plan {i}", description: $"From {i}"), ct),
                    TransfersApi.PutAsync(browser, ids[i], Transfer(checking, visa, -7_000 - i), versions[0], ct),
                    TransfersApi.PutAsync(browser, ids[i + 1], Ended(checking, -8_000 - i), versions[1], ct),
                    TransfersApi.PutAsync(
                        browser, other, Ended(savings, 9_000 + i), (versions[2].Item2!.Value, versions[2].Item1), ct));

                Assert.Equal(HttpStatusCode.NoContent, responses[0].StatusCode);
                Assert.All(
                    responses,
                    response => Assert.True(response.StatusCode is HttpStatusCode.NoContent or HttpStatusCode.Conflict, $"{response}"));
                if (responses[3].StatusCode == HttpStatusCode.NoContent)
                {
                    left.Add(other);
                }

                await using var db = await Database.OpenAsync(app, ct);
                var transactions = await db.Transactions.ToDictionaryAsync(t => t.Id, ct);
                Assert.All(transactions.Values.Where(t => t.OtherSideId is not null), t =>
                {
                    var linked = transactions[t.OtherSideId!.Value];
                    Assert.Equal((t.Id, -t.Amount), (linked.OtherSideId, linked.Amount));
                    Assert.NotEqual(t.AccountId, linked.AccountId);
                });
                Assert.Equal(
                    left,
                    transactions.Values.Where(t => t.OtherSideId is null && t.RecurringTransactionId is null).Select(t => t.Id).ToHashSet());
            }
        }
    }

    [Theory]
    [InlineData(true, true)]
    [InlineData(true, false)]
    [InlineData(false, true)]
    [InlineData(false, false)]
    public async Task Whichever_comes_first_of_changing_all_and_moving_or_ending_a_transfer_the_sides_match(
        bool moves, bool editFirst)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, savings, rule, side, other) = await SetUpTransferAsync(browser, ct);
            var visa = await TransfersApi.CreateAccountAsync(browser, "Visa", ct);
            var versions = await TransfersApi.ReadVersionsAsync(browser, side, ct);
            var ruleVersion = await RecurringTransactionsApi.ReadVersionAsync(browser, rule, ct);

            // Holds up both, so that the second one has found the transfer as it was before the first one changes it.
            await using var db = await Database.OpenAsync(app, ct);
            await using var holding = await db.Database.BeginTransactionAsync(ct);
            await db.Database.ExecuteSqlAsync($"""SELECT 1 FROM "Transactions" WHERE "Id" IN ({side}, {other}) FOR UPDATE""", ct);
            Task<HttpResponseMessage> EditAsync() => TransfersApi.PutAsync(
                browser, side, moves ? Transfer(checking, visa, -5_000) : Ended(checking, -5_000), versions, ct);
            Task<HttpResponseMessage> ChangeAsync() =>
                RecurringTransactionsApi.PutAsync(browser, rule, Rule(checking, -6_000, "Plan"), ct, ruleVersion);
            var first = editFirst ? EditAsync() : ChangeAsync();
            await Task.Delay(TimeSpan.FromMilliseconds(500), ct);
            var second = editFirst ? ChangeAsync() : EditAsync();
            await Task.Delay(TimeSpan.FromMilliseconds(500), ct);
            Assert.False(first.IsCompleted);
            Assert.False(second.IsCompleted);
            await holding.CommitAsync(ct);

            using var firstResponse = await first;
            using var secondResponse = await second;
            Assert.Equal(HttpStatusCode.NoContent, firstResponse.StatusCode);
            Assert.Equal(editFirst ? HttpStatusCode.NoContent : HttpStatusCode.Conflict, secondResponse.StatusCode);
            var balances = await ReadBalancesAsync(browser, checking, savings, ct);
            Assert.Equal(
                (editFirst, moves) switch
                {
                    (true, true) => (-6_000, 0, 6_000),
                    (true, false) => (-6_000, 0, 0),
                    (false, _) => (-6_000, 6_000, 0),
                },
                (balances.Item1, balances.Item2, (await TransfersApi.ReadAsync(browser, visa, ct)).Balance));
        }
    }

    [Fact]
    public async Task Changing_all_locks_the_sides_in_the_same_order_as_an_edit_of_the_transfer()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var (checking, savings, rule, side, other) = await SetUpTransferAsync(browser, ct);
            // IDs usually ascend, which would hide a wrong order. Now, the other side comes first.
            var first = new Guid("00000000-0000-0000-0000-000000000001");
            await using var db = await Database.OpenAsync(app, ct);
            await db.Database.ExecuteSqlAsync(
                $"""
                UPDATE "Transactions" SET
                    "Id" = CASE WHEN "Id" = {other} THEN {first} ELSE "Id" END,
                    "OtherSideId" = CASE WHEN "Id" = {side} THEN {first} ELSE "OtherSideId" END
                WHERE "Id" IN ({side}, {other})
                """,
                ct);

            // What an edit does, one side after the other.
            await using var editing = await db.Database.BeginTransactionAsync(ct);
            await db.Database.ExecuteSqlAsync($"""SELECT 1 FROM "Transactions" WHERE "Id" = {first} FOR UPDATE""", ct);
            var changing = RecurringTransactionsApi.PutAsync(browser, rule, Rule(checking, -6_000, "Plan"), ct);
            await Task.Delay(TimeSpan.FromMilliseconds(500), ct);
            Assert.False(changing.IsCompleted);
            await db.Database.ExecuteSqlAsync($"""SELECT 1 FROM "Transactions" WHERE "Id" = {side} FOR UPDATE NOWAIT""", ct);
            await editing.CommitAsync(ct);

            using var changed = await changing;
            Assert.Equal(HttpStatusCode.NoContent, changed.StatusCode);
            Assert.Equal((-6_000, 6_000), await ReadBalancesAsync(browser, checking, savings, ct));
        }
    }

    [Fact]
    public async Task Changing_all_waits_for_a_transaction_that_is_becoming_a_transfer_and_then_changes_its_other_side()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var checking = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
            var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);
            var rule = await SetUpAsync(browser, checking, ct);
            var side = Assert.Single((await TransfersApi.ReadAsync(browser, checking, ct)).Transactions);
            var version = await RecurringTransactionsApi.ReadVersionAsync(browser, rule, ct);

            // Holds up the edit that turns it into a transfer, while that keeps the rule from being changed.
            await using var db = await Database.OpenAsync(app, ct);
            await using var holding = await db.Database.BeginTransactionAsync(ct);
            await db.Database.ExecuteSqlAsync($"""SELECT 1 FROM "Transactions" WHERE "Id" = {side} FOR UPDATE""", ct);
            var turning = TurnIntoTransferAsync(browser, side, checking, savings, ct);
            await Task.Delay(TimeSpan.FromMilliseconds(500), ct);
            var changing = RecurringTransactionsApi.PutAsync(browser, rule, Rule(checking, -6_000, "Holidays"), ct, version);
            await Task.Delay(TimeSpan.FromMilliseconds(500), ct);
            Assert.False(turning.IsCompleted);
            Assert.False(changing.IsCompleted);
            await holding.CommitAsync(ct);

            await turning;
            using var changed = await changing;
            Assert.Equal(HttpStatusCode.NoContent, changed.StatusCode);
            Assert.Equal((-6_000, 6_000), await ReadBalancesAsync(browser, checking, savings, ct));
            var other = Assert.Single((await TransfersApi.ReadAsync(browser, savings, ct)).Transactions);
            Assert.Equal((6_000, "Holidays", null), ReadFields(await TransactionsApi.ReadTransactionAsync(browser, other, ct)));
        }
    }

    /// <summary>A rule for 50.00 a week, whose transaction of today goes from "Checking" to "Savings".</summary>
    private static async Task<(Guid Checking, Guid Savings, Guid Rule, Guid Side, Guid Other)> SetUpTransferAsync(
        HttpClient browser, CancellationToken ct)
    {
        var checking = await TransfersApi.CreateAccountAsync(browser, "Checking", ct);
        var savings = await TransfersApi.CreateAccountAsync(browser, "Savings", ct);
        var rule = await SetUpAsync(browser, checking, ct);
        var side = Assert.Single((await TransfersApi.ReadAsync(browser, checking, ct)).Transactions);
        await TurnIntoTransferAsync(browser, side, checking, savings, ct);
        return (checking, savings, rule, side, Assert.Single((await TransfersApi.ReadAsync(browser, savings, ct)).Transactions));
    }

    private static Task<Guid> SetUpAsync(HttpClient browser, Guid account, CancellationToken ct) =>
        RecurringTransactionsApi.SetUpAsync(
            browser,
            account,
            new
            {
                amount = -5_000,
                title = "Plan",
                intervalCount = 1,
                intervalUnit = "weeks",
                firstDate = TransactionsApi.Today,
                timeZone = "Etc/UTC",
            },
            ct);

    /// <summary>Copies the only transaction of the rule, as if it had been due more often.</summary>
    private static async Task AddMissedAsync(DistributedApplication app, Guid rule, int total, CancellationToken ct)
    {
        await using var db = await Database.OpenAsync(app, ct);
        var first = await db.Transactions.SingleAsync(t => t.RecurringTransactionId == rule, ct);
        db.Transactions.AddRange(Enumerable.Range(1, total - 1).Select(_ => new Api.Common.Accounts.Transaction
        {
            AccountId = first.AccountId,
            RecurringTransactionId = rule,
            Type = first.Type,
            Date = first.Date,
            Amount = first.Amount,
            Currency = first.Currency,
            Title = first.Title,
            CreatedAt = first.CreatedAt,
            TimeZone = first.TimeZone,
        }));
        await db.SaveChangesAsync(ct);
    }

    private static async Task<Guid> ReadOtherSideAsync(DistributedApplication app, Guid id, CancellationToken ct)
    {
        await using var db = await Database.OpenAsync(app, ct);
        return (await db.Transactions.SingleAsync(t => t.Id == id, ct)).OtherSideId!.Value;
    }

    private static async Task TurnIntoTransferAsync(
        HttpClient browser, Guid id, Guid accountId, Guid otherAccountId, CancellationToken ct)
    {
        using var edited = await TransactionsApi.PutAsync(browser, id, Transfer(accountId, otherAccountId, -5_000), ct);
        Assert.Equal(HttpStatusCode.NoContent, edited.StatusCode);
    }

    /// <summary>Changes the texts of one side of a transfer.</summary>
    private static async Task CorrectAsync(
        HttpClient browser,
        Guid id,
        Guid accountId,
        Guid otherAccountId,
        long amount,
        string title,
        string description,
        CancellationToken ct)
    {
        using var corrected = await TransfersApi.PutAsync(
            browser,
            id,
            new { accountId, otherAccountId, amount, date = TransactionsApi.Today, title, description, timeZone = "UTC" },
            await TransfersApi.ReadVersionsAsync(browser, id, ct),
            ct);
        Assert.Equal(HttpStatusCode.NoContent, corrected.StatusCode);
    }

    private static async Task SaveAsync(HttpClient browser, Guid rule, object edit, CancellationToken ct)
    {
        using var saved = await RecurringTransactionsApi.PutAsync(browser, rule, edit, ct);
        Assert.Equal(HttpStatusCode.NoContent, saved.StatusCode);
    }

    private static object Transfer(Guid accountId, Guid otherAccountId, long amount) =>
        new { accountId, otherAccountId, amount, date = TransactionsApi.Today, title = "Plan", timeZone = "UTC" };

    /// <summary>Turns a transfer back into an expense or income.</summary>
    private static object Ended(Guid accountId, long amount) => new
    {
        accountId,
        amount,
        date = TransactionsApi.Today,
        title = "Plan",
        timeZone = "UTC",
        acceptOtherSideDeletion = true,
    };

    private static object Rule(
        Guid accountId, long amount, string title, string? payee = null, string? description = null, string applyTo = "all") => new
        {
            accountId,
            amount,
            title,
            payeeName = payee,
            description,
            intervalCount = 1,
            intervalUnit = "weeks",
            nextDate = TransactionsApi.Today.AddDays(7),
            applyTo,
        };

    private static (long Amount, string? Title, string? Description) ReadFields(JsonElement transaction) => (
        transaction.GetProperty("amount").GetInt64(),
        transaction.GetProperty("title").GetString(),
        transaction.GetProperty("description").GetString());

    private static Guid? RuleIdOf(JsonElement transaction)
    {
        var rule = transaction.GetProperty("recurringTransaction");
        return rule.ValueKind == JsonValueKind.Null ? null : rule.GetProperty("id").GetGuid();
    }

    /// <summary>The rule that an Account's list gives for its only transaction.</summary>
    private static async Task<Guid?> ReadListedRuleAsync(HttpClient browser, Guid account, CancellationToken ct)
    {
        var rule = Assert.Single((await TransactionsApi.ReadAsync(browser, account, ct)).Transactions).GetProperty("recurringTransactionId");
        return rule.ValueKind == JsonValueKind.Null ? null : rule.GetGuid();
    }

    private static string? OtherAccountOf(JsonElement transaction) =>
        transaction.GetProperty("otherAccount").GetProperty("name").GetString();

    private static async Task<(long, long)> ReadBalancesAsync(
        HttpClient browser, Guid checking, Guid savings, CancellationToken ct) => (
        (await TransfersApi.ReadAsync(browser, checking, ct)).Balance,
        (await TransfersApi.ReadAsync(browser, savings, ct)).Balance);
}
