using Kontorfish.Api.IntegrationTests.Features.Accounts;

namespace Kontorfish.Api.IntegrationTests.Features.Transactions;

public sealed class ListTransactionsTests(SharedApp sharedApp)
{
    [Fact]
    public async Task A_new_Account_has_no_transactions()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var id = await TransactionsApi.CreateAccountAsync(browser, ct);

            var (account, transactions) = await TransactionsApi.ReadAsync(browser, id, ct);

            Assert.Empty(transactions);
            Assert.Equal(id, account.GetProperty("id").GetGuid());
            Assert.Equal("Wallet", account.GetProperty("name").GetString());
            Assert.Equal("EUR", account.GetProperty("currency").GetString());
            Assert.Equal(0, account.GetProperty("balance").GetInt64());
        }
    }

    [Fact]
    public async Task The_newest_come_first_and_the_opening_transaction_last_on_its_day()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var id = await TransactionsApi.CreateAccountAsync(browser, ct, startingBalance: 500);
            // Read afterwards, so that it is never before the opening transaction's day.
            var opened = TransactionsApi.Today;
            (string Title, int DaysAgo)[] recorded =
                [("Today, first", 0), ("Last week", 7), ("Today, second", 0), ("Yesterday, first", 1), ("Yesterday, second", 1), ("Today, third", 0)];
            foreach (var (title, daysAgo) in recorded)
            {
                await TransactionsApi.RecordAsync(browser, id, title, 1, opened.AddDays(-daysAgo), ct, acceptBeforeStart: true);
            }

            var (_, transactions) = await TransactionsApi.ReadAsync(browser, id, ct);

            Assert.Equal(
                ["Today, third", "Today, second", "Today, first", null, "Yesterday, second", "Yesterday, first", "Last week"],
                transactions.Select(transaction => transaction.GetProperty("title").GetString()));
            var opening = transactions[3];
            Assert.Equal("opening", opening.GetProperty("type").GetString());
            Assert.Equal(500, opening.GetProperty("amount").GetInt64());
        }
    }

    [Fact]
    public async Task Each_Account_has_its_own_transactions_and_balance()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var first = await TransactionsApi.CreateAccountAsync(browser, ct);
            var second = await TransactionsApi.CreateAccountAsync(browser, ct, name: "Other");
            await TransactionsApi.RecordAsync(browser, first, "In the first", 100, TransactionsApi.Today, ct);
            await TransactionsApi.RecordAsync(browser, second, "In the second", -30, TransactionsApi.Today, ct);

            foreach (var (id, title, balance) in (ValueTuple<Guid, string, long>[])[(first, "In the first", 100), (second, "In the second", -30)])
            {
                var (account, transactions) = await TransactionsApi.ReadAsync(browser, id, ct);
                Assert.Equal(title, Assert.Single(transactions).GetProperty("title").GetString());
                Assert.Equal(balance, account.GetProperty("balance").GetInt64());
            }
        }
    }
}
