using System.Text.Json;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Authentication;

namespace Kontorfish.Api.IntegrationTests.Features.Transactions;

/// <summary>Transactions that refer to their payee by its ID (ADR 0021).</summary>
public sealed class PayeeIdTests(SharedApp sharedApp)
{
    [Fact]
    public async Task An_ID_uses_the_existing_payee_and_every_answer_has_its_ID_and_name()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            await PayeesApi.RecordAsync(browser, account, "Rewe", ct);
            var rewe = await PayeesApi.FindIdAsync(browser, "Rewe", ct);
            var edited = await PayeesApi.RecordAsync(browser, account, "Edeka", ct);

            using var created = await TransactionsApi.PostAsync(browser, account, PayeesApi.Expense(account, rewe), ct);
            using var saved = await TransactionsApi.PutAsync(browser, edited, PayeesApi.Expense(account, rewe), ct);

            Assert.Equal([HttpStatusCode.Created, HttpStatusCode.NoContent], [created.StatusCode, saved.StatusCode]);
            Assert.Equal((rewe, "Rewe"), PayeesApi.PayeeIn(await TransactionsApi.ReadTransactionAsync(browser, edited, ct)));
            Assert.Equal(
                [(rewe, "Rewe"), (rewe, "Rewe"), (rewe, "Rewe")],
                (await TransactionsApi.ReadAsync(browser, account, ct)).Transactions.Select(PayeesApi.PayeeIn));
            var suggested = await browser.GetFromJsonAsync<JsonElement>(new Uri("/api/payees", UriKind.Relative), ct);
            Assert.Equal([(rewe, "Rewe")], suggested.GetProperty("payees").EnumerateArray().Select(PayeesApi.IdAndNameOf));
            // Editing removed the last mention.
            Assert.Equal(["Rewe"], await PayeesApi.ListAsync(app, ct));
        }
    }

    [Fact]
    public async Task Further_parts_of_the_list_have_the_ID_and_name_too()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            for (var i = 0; i < 51; i++)
            {
                await PayeesApi.RecordAsync(browser, account, i == 0 ? "Rewe" : null, ct);
            }

            var page = await TransactionsApi.ReadPageAsync(browser, account, "UTC", ct);
            var more = await TransactionsApi.ReadMoreAsync(browser, account, page.GetProperty("moreTransactions").GetString()!, ct);

            Assert.Equal(
                (await PayeesApi.FindIdAsync(browser, "Rewe", ct), "Rewe"),
                PayeesApi.PayeeIn(Assert.Single(more.GetProperty("transactions").EnumerateArray())));
        }
    }

    [Fact]
    public async Task An_ID_that_does_not_exist_or_is_in_another_Workspace_is_rejected_and_nothing_saved()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        var (other, _) = await OtherUser.SignInAsync(app, ct);
        using (browser)
        using (other)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var edited = await PayeesApi.RecordAsync(browser, account, "Rewe", ct);
            await PayeesApi.RecordAsync(other, await TransactionsApi.CreateAccountAsync(other, ct), "Doctor", ct);
            var version = await TransactionsApi.ReadVersionAsync(browser, edited, ct);

            foreach (var id in (Guid[])[Guid.NewGuid(), await PayeesApi.FindIdAsync(other, "Doctor", ct)])
            {
                using var created = await TransactionsApi.PostAsync(browser, account, PayeesApi.Expense(account, id), ct);
                using var saved = await TransactionsApi.PutAsync(browser, edited, PayeesApi.Expense(account, id), ct);

                foreach (var response in (HttpResponseMessage[])[created, saved])
                {
                    Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
                    Assert.Equal(["#/payeeId payee.unknown {}"], await InputErrors.ReadAsync(response, ct));
                }
            }

            Assert.Equal(version, await TransactionsApi.ReadVersionAsync(browser, edited, ct));
            Assert.Single((await TransactionsApi.ReadAsync(browser, account, ct)).Transactions);
            Assert.Equal(["Doctor", "Rewe"], await PayeesApi.ListAsync(app, ct));
        }
    }

    [Theory]
    [InlineData(true, true, false, "#/payeeName payee.idAndName {}")]
    [InlineData(true, false, true, "#/payeeId payee.withOtherAccount {}")]
    [InlineData(false, true, true, "#/payeeName payee.withOtherAccount {}")]
    [InlineData(true, true, true, "#/payeeName payee.idAndName {}", "#/payeeId payee.withOtherAccount {}")]
    public async Task Naming_the_payee_in_more_than_one_way_is_rejected(
        bool withId, bool withName, bool withOtherAccount, params string[] errors)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var savings = await TransactionsApi.CreateAccountAsync(browser, ct, name: "Savings");
            var edited = await PayeesApi.RecordAsync(browser, account, "Rewe", ct);
            var request = new
            {
                accountId = account,
                amount = -100,
                date = "2026-12-01",
                title = "Shopping",
                payeeId = withId ? await PayeesApi.FindIdAsync(browser, "Rewe", ct) : (Guid?)null,
                payeeName = withName ? "Edeka" : null,
                otherAccountId = withOtherAccount ? savings : (Guid?)null,
                timeZone = "UTC",
            };

            using var created = await TransactionsApi.PostAsync(browser, account, request, ct);
            using var saved = await TransactionsApi.PutAsync(browser, edited, request, ct);

            Assert.Equal(errors, await InputErrors.ReadAsync(created, ct));
            Assert.Equal(errors, await InputErrors.ReadAsync(saved, ct));
            Assert.Equal(["Rewe"], await PayeesApi.ListAsync(app, ct));
        }
    }
}
