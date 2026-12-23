using System.Text.Json;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Authentication;

namespace Kontorfish.Api.IntegrationTests.Features.Transactions;

public sealed class ListTransactionsInPartsTests(SharedApp sharedApp)
{
    private const int PartSize = 50;

    [Theory]
    // The opening transaction, last of its day, then ends the first part or starts the second.
    [InlineData(PartSize - 1)]
    [InlineData(PartSize)]
    public async Task Loading_every_part_lists_each_transaction_once_in_order(int recordedToday)
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct, startingBalance: 1_000);
            var today = TransactionsApi.Today;
            List<string?> expected = [];
            for (var i = 1; i <= recordedToday; i++)
            {
                await TransactionsApi.RecordAsync(browser, account, $"Today {i}", 1, today, ct);
                expected.Insert(0, $"Today {i}");
            }

            expected.Add(null);
            for (var daysAgo = 1; daysAgo <= PartSize + 5; daysAgo++)
            {
                await TransactionsApi.RecordAsync(
                    browser, account, $"{daysAgo} days ago", 1, today.AddDays(-daysAgo), ct, acceptBeforeStart: true);
                expected.Add($"{daysAgo} days ago");
            }

            var page = await TransactionsApi.ReadPageAsync(browser, account, "UTC", ct);
            var (titles, parts) = await ReadAllAsync(browser, account, page, "transactions", "moreTransactions", ct);

            Assert.Equal(expected, titles);
            Assert.Equal(3, parts);
            Assert.Equal(1_000 + recordedToday + PartSize + 5, page.GetProperty("account").GetProperty("balance").GetInt64());
        }
    }

    [Fact]
    public async Task Upcoming_transactions_are_loaded_in_parts_of_their_own_with_the_nearest_first()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var tomorrow = TransactionsApi.Today.AddDays(1);
            await TransactionsApi.RecordAsync(browser, account, "Today", -1, TransactionsApi.Today, ct);
            List<string?> expected = [];
            for (var i = 1; i <= PartSize + 2; i++)
            {
                await TransactionsApi.RecordAsync(browser, account, $"Tomorrow {i}", -1, tomorrow, ct);
                expected.Insert(0, $"Tomorrow {i}");
            }

            await TransactionsApi.RecordAsync(browser, account, "In a week", -1, tomorrow.AddDays(6), ct);
            expected.Add("In a week");

            var page = await TransactionsApi.ReadPageAsync(browser, account, "UTC", ct);
            var (titles, parts) = await ReadAllAsync(browser, account, page, "upcoming", "moreUpcoming", ct);

            Assert.Equal(expected, titles);
            Assert.Equal(2, parts);
            Assert.Equal(["Today"], TitlesOf(page.GetProperty("transactions")));
            Assert.Equal(JsonValueKind.Null, page.GetProperty("moreTransactions").ValueKind);
            Assert.Equal(-(PartSize + 4), page.GetProperty("account").GetProperty("projectedBalance").GetInt64());
        }
    }

    [Fact]
    public async Task Changes_since_the_previous_part_cause_neither_gaps_nor_duplicates()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var today = TransactionsApi.Today;
            List<Guid> ids = [];
            for (var daysAgo = 0; daysAgo < PartSize + 3; daysAgo++)
            {
                ids.Add(await TransactionsApi.RecordAsync(browser, account, $"{daysAgo} days ago", 1, today.AddDays(-daysAgo), ct));
            }

            var page = await TransactionsApi.ReadPageAsync(browser, account, "UTC", ct);
            var after = page.GetProperty("moreTransactions").GetString()!;
            // The last one of the first part, which marks where it ended, and one in the next part.
            using (var deleted = await TransactionsApi.DeleteAsync(browser, ids[PartSize - 1], ct))
            using (var alsoDeleted = await TransactionsApi.DeleteAsync(browser, ids[PartSize + 1], ct))
            {
                Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
                Assert.Equal(HttpStatusCode.NoContent, alsoDeleted.StatusCode);
            }

            // Entered last, it comes first on its day, before the position, like the one for today: the page shows it once
            // it loads its first part again.
            await TransactionsApi.RecordAsync(browser, account, "New, on the last day of the first part", 1, today.AddDays(-PartSize + 1), ct);
            await TransactionsApi.RecordAsync(browser, account, "New today", 1, today, ct);
            await TransactionsApi.RecordAsync(browser, account, "New, long ago", 1, today.AddDays(-PartSize - 1), ct);

            var part = await TransactionsApi.ReadMoreAsync(browser, account, after, ct);

            Assert.Equal(
                [$"{PartSize} days ago", "New, long ago", $"{PartSize + 2} days ago"],
                TitlesOf(part.GetProperty("transactions")));
            Assert.Equal(JsonValueKind.Null, part.GetProperty("more").ValueKind);
        }
    }

    [Fact]
    public async Task Another_Users_Account_is_not_found_whatever_the_position()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, admin) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        var (other, _) = await OtherUser.SignInAsync(app, ct);
        using (admin)
        using (other)
        {
            var others = await TransactionsApi.CreateAccountAsync(other, ct);
            for (var i = 0; i <= PartSize; i++)
            {
                await TransactionsApi.RecordAsync(other, others, $"Secret {i}", 1, TransactionsApi.Today, ct);
            }

            var after = (await TransactionsApi.ReadPageAsync(other, others, "UTC", ct)).GetProperty("moreTransactions").GetString()!;
            foreach (var account in (Guid[])[others, Guid.NewGuid()])
            {
                foreach (var position in (string[])[after, "nonsense"])
                {
                    using var response = await TransactionsApi.GetMoreAsync(admin, account, position, ct);
                    Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
                }
            }
        }
    }

    [Theory]
    [InlineData("")]
    [InlineData("nonsense")]
    [InlineData("x.2026-12-31.n.0.00000000000000000000000000000000")]
    public async Task A_position_that_no_list_returned_is_rejected(string after)
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);

            using var response = await TransactionsApi.GetMoreAsync(browser, account, after, ct);

            Assert.Equal(["#/after after.invalid {}"], await InputErrors.ReadAsync(response, ct));
        }
    }

    /// <summary>Follows the section from the first part to the last. Returns the titles and how many parts there were.</summary>
    private static async Task<(List<string?> Titles, int Parts)> ReadAllAsync(
        HttpClient browser, Guid account, JsonElement page, string section, string more, CancellationToken ct)
    {
        List<string?> titles = [.. TitlesOf(page.GetProperty(section))];
        Assert.True(titles.Count <= PartSize);
        var parts = 1;
        var after = page.GetProperty(more);
        while (after.ValueKind != JsonValueKind.Null)
        {
            var part = await TransactionsApi.ReadMoreAsync(browser, account, after.GetString()!, ct);
            var transactions = TitlesOf(part.GetProperty("transactions"));
            Assert.InRange(transactions.Count, 1, PartSize);
            titles.AddRange(transactions);
            parts++;
            after = part.GetProperty("more");
        }

        return (titles, parts);
    }

    private static List<string?> TitlesOf(JsonElement transactions) =>
        [.. transactions.EnumerateArray().Select(transaction => transaction.GetProperty("title").GetString())];
}
