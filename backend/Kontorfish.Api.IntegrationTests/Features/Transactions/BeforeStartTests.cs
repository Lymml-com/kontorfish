using System.Text.Json;
using Kontorfish.Api.IntegrationTests.Features.Accounts;

namespace Kontorfish.Api.IntegrationTests.Features.Transactions;

/// <summary>The warning about transactions dated before the starting balance, which may already include them.</summary>
public sealed class BeforeStartTests(SharedApp sharedApp)
{
    private const string Warning = """#/date date.beforeStart {"start":"2026-12-01"}""";

    [Fact]
    public async Task A_new_transaction_before_the_start_is_saved_only_once_accepted_and_then_counts_unmarked()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await CreateAccountStartingAsync(browser, "2026-12-01", ct);
            var onTheDay = await TransactionsApi.RecordAsync(browser, account, "Groceries", -1_250, new DateOnly(2026, 12, 1), ct);
            var before = new { amount = -350, date = "2026-11-30", title = "Coffee", timeZone = "UTC" };

            using var warned = await TransactionsApi.PostAsync(browser, account, before, ct);

            Assert.Equal([Warning], await InputErrors.ReadAsync(warned, ct));
            Assert.Equal((8_750, 2), await ReadAccountAsync(browser, account, ct));

            using var accepted = await TransactionsApi.PostAsync(browser, account, Accepted(before), ct);

            Assert.Equal(HttpStatusCode.Created, accepted.StatusCode);
            Assert.Equal((8_400, 3), await ReadAccountAsync(browser, account, ct));
            var transactions = (await TransactionsApi.ReadAsync(browser, account, ct)).Transactions;
            var coffee = transactions.Single(transaction => transaction.GetProperty("title").GetString() == "Coffee");
            var groceries = transactions.Single(transaction => transaction.GetProperty("id").GetGuid() == onTheDay);
            Assert.Equal(Properties(groceries), Properties(coffee));
        }
    }

    [Fact]
    public async Task Invalid_input_is_reported_before_the_warning()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await CreateAccountStartingAsync(browser, "2026-12-01", ct);
            await TransactionsApi.RecordAsync(browser, account, "Groceries", -1_250, new DateOnly(2026, 12, 1), ct);

            using var created = await TransactionsApi.PostAsync(
                browser, account, new { amount = 0, date = "2026-11-30", title = "Coffee", timeZone = "UTC" }, ct);
            using var moved = await TransactionsApi.EditStartingBalanceAsync(
                browser, account, new { amount = 0, date = "2026-12-02", timeZone = "UTC" }, ct);

            Assert.Equal(["#/amount amount.zero {}"], await InputErrors.ReadAsync(created, ct));
            Assert.Equal(["#/amount amount.zero {}"], await InputErrors.ReadAsync(moved, ct));
        }
    }

    [Fact]
    public async Task An_Account_without_a_starting_balance_never_warns()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);

            await TransactionsApi.RecordAsync(browser, account, "Coffee", -350, new DateOnly(1900, 1, 1), ct);
        }
    }

    [Fact]
    public async Task Moving_a_transaction_before_the_start_warns_and_other_edits_then_do_not()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await CreateAccountStartingAsync(browser, "2026-12-01", ct);
            var later = await CreateAccountStartingAsync(browser, "2026-12-01", ct, "Later");
            var without = await TransactionsApi.CreateAccountAsync(browser, ct, name: "Without");
            var id = await TransactionsApi.RecordAsync(browser, without, "Coffee", -350, new DateOnly(2026, 11, 30), ct);
            var edit = new { accountId = later, amount = -350, date = "2026-11-30", title = "Coffee", timeZone = "UTC" };

            using var toAccount = await TransactionsApi.PutAsync(browser, id, edit, ct);
            Assert.Equal([Warning], await InputErrors.ReadAsync(toAccount, ct));

            using var toAccountAccepted = await TransactionsApi.PutAsync(browser, id, Accepted(edit), ct);
            Assert.Equal(HttpStatusCode.NoContent, toAccountAccepted.StatusCode);

            using var retitled = await TransactionsApi.PutAsync(browser, id, edit with { title = "Espresso" }, ct);
            Assert.Equal(HttpStatusCode.NoContent, retitled.StatusCode);

            using var redated = await TransactionsApi.PutAsync(browser, id, edit with { date = "2026-11-29" }, ct);
            Assert.Equal([Warning], await InputErrors.ReadAsync(redated, ct));

            using var toOtherAccount = await TransactionsApi.PutAsync(browser, id, edit with { accountId = account }, ct);
            Assert.Equal([Warning], await InputErrors.ReadAsync(toOtherAccount, ct));

            var onTheDay = await TransactionsApi.RecordAsync(browser, account, "Bread", -200, new DateOnly(2026, 12, 2), ct);
            using var toTheDay = await TransactionsApi.PutAsync(
                browser, onTheDay, edit with { accountId = account, date = "2026-12-01" }, ct);
            Assert.Equal(HttpStatusCode.NoContent, toTheDay.StatusCode);

            Assert.Equal((9_650, 2), await ReadAccountAsync(browser, later, ct));
            Assert.Equal((9_650, 2), await ReadAccountAsync(browser, account, ct));
        }
    }

    [Fact]
    public async Task Adding_a_starting_balance_after_transactions_warns()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            await TransactionsApi.RecordAsync(browser, account, "Coffee", -350, new DateOnly(2026, 11, 30), ct);
            var start = new { amount = 10_000, date = "2026-12-01", timeZone = "UTC" };

            using var warned = await TransactionsApi.AddStartingBalanceAsync(browser, account, start, ct);

            Assert.Equal([Warning], await InputErrors.ReadAsync(warned, ct));
            Assert.Equal((-350, 1), await ReadAccountAsync(browser, account, ct));

            using var onTheDay = await TransactionsApi.AddStartingBalanceAsync(browser, account, start with { date = "2026-11-30" }, ct);
            Assert.Equal(HttpStatusCode.Created, onTheDay.StatusCode);
            using var deleted = await TransactionsApi.DeleteStartingBalanceAsync(browser, account, ct);
            Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);

            using var accepted = await TransactionsApi.AddStartingBalanceAsync(browser, account, Accepted(start), ct);

            Assert.Equal(HttpStatusCode.Created, accepted.StatusCode);
            Assert.Equal((9_650, 2), await ReadAccountAsync(browser, account, ct));
        }
    }

    [Fact]
    public async Task Moving_the_starting_balance_warns_only_past_transactions_that_were_not_before_it_already()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await CreateAccountStartingAsync(browser, "2026-11-20", ct);
            await TransactionsApi.RecordAsync(browser, account, "Bread", -200, new DateOnly(2026, 11, 25), ct);
            var start = new { amount = 10_000, date = "2026-12-01", timeZone = "UTC" };

            using var warned = await TransactionsApi.EditStartingBalanceAsync(browser, account, start, ct);
            Assert.Equal([Warning], await InputErrors.ReadAsync(warned, ct));

            using var accepted = await TransactionsApi.EditStartingBalanceAsync(browser, account, Accepted(start), ct);
            Assert.Equal(HttpStatusCode.NoContent, accepted.StatusCode);

            using var amount = await TransactionsApi.EditStartingBalanceAsync(browser, account, start with { amount = 20_000 }, ct);
            Assert.Equal(HttpStatusCode.NoContent, amount.StatusCode);
            using var further = await TransactionsApi.EditStartingBalanceAsync(browser, account, start with { date = "2026-12-05" }, ct);
            Assert.Equal(HttpStatusCode.NoContent, further.StatusCode);
            using var back = await TransactionsApi.EditStartingBalanceAsync(browser, account, start with { date = "2026-11-10" }, ct);
            Assert.Equal(HttpStatusCode.NoContent, back.StatusCode);

            using var again = await TransactionsApi.EditStartingBalanceAsync(browser, account, start, ct);
            Assert.Equal([Warning], await InputErrors.ReadAsync(again, ct));
            Assert.Equal((9_800, 2), await ReadAccountAsync(browser, account, ct));
        }
    }

    private static async Task<Guid> CreateAccountStartingAsync(
        HttpClient browser, string date, CancellationToken ct, string name = "Wallet")
    {
        var account = await TransactionsApi.CreateAccountAsync(browser, ct, name: name);
        using var added = await TransactionsApi.AddStartingBalanceAsync(
            browser, account, new { amount = 10_000, date, timeZone = "UTC" }, ct);
        Assert.Equal(HttpStatusCode.Created, added.StatusCode);
        return account;
    }

    private static JsonElement Accepted(object request)
    {
        var json = JsonSerializer.SerializeToNode(request, JsonSerializerOptions.Web)!.AsObject();
        json["acceptBeforeStart"] = true;
        return JsonSerializer.SerializeToElement(json);
    }

    private static IEnumerable<string> Properties(JsonElement transaction) =>
        transaction.EnumerateObject().Select(property => property.Name).Order();

    private static async Task<(long Balance, int Transactions)> ReadAccountAsync(HttpClient browser, Guid id, CancellationToken ct)
    {
        var (account, transactions) = await TransactionsApi.ReadAsync(browser, id, ct);
        return (account.GetProperty("balance").GetInt64(), transactions.Count);
    }
}
