using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Authentication;

namespace Kontorfish.Api.IntegrationTests.Features.Transactions;

public sealed class DeleteTransactionTests(SharedApp sharedApp)
{
    [Fact]
    public async Task A_deleted_transaction_is_gone_and_no_longer_counts()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var coffee = await TransactionsApi.RecordAsync(browser, account, "Coffee", -350, new DateOnly(2026, 12, 1), ct);
            var salary = await TransactionsApi.RecordAsync(browser, account, "Salary", 300_000, new DateOnly(2026, 12, 1), ct);

            using var deleted = await TransactionsApi.DeleteAsync(browser, coffee, ct);

            Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
            var (shown, transactions) = await TransactionsApi.ReadAsync(browser, account, ct);
            Assert.Equal(salary, Assert.Single(transactions).GetProperty("id").GetGuid());
            Assert.Equal(300_000, shown.GetProperty("balance").GetInt64());
            using var read = await TransactionsApi.GetTransactionAsync(browser, coffee, ct);
            Assert.Equal(HttpStatusCode.NotFound, read.StatusCode);
            using var again = await TransactionsApi.DeleteAsync(browser, coffee, ct);
            Assert.Equal(HttpStatusCode.NotFound, again.StatusCode);
        }
    }

    [Fact]
    public async Task The_opening_transaction_and_those_of_other_Users_stay()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, admin) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        var (other, _) = await OtherUser.SignInAsync(app, ct);
        using (admin)
        using (other)
        {
            var own = await TransactionsApi.CreateAccountAsync(admin, ct, startingBalance: 500);
            var opening = Assert.Single((await TransactionsApi.ReadAsync(admin, own, ct)).Transactions).GetProperty("id").GetGuid();
            var others = await TransactionsApi.CreateAccountAsync(other, ct);
            var othersId = await TransactionsApi.RecordAsync(other, others, "Private", -350, new DateOnly(2026, 12, 1), ct);

            foreach (var id in (Guid[])[opening, othersId])
            {
                using var response = await TransactionsApi.DeleteAsync(admin, id, ct);
                Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            }

            Assert.Single((await TransactionsApi.ReadAsync(admin, own, ct)).Transactions);
            Assert.Single((await TransactionsApi.ReadAsync(other, others, ct)).Transactions);
        }
    }
}
