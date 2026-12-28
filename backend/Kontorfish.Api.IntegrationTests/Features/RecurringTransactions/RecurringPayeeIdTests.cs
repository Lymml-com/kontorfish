using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Authentication;
using Kontorfish.Api.IntegrationTests.Features.Payees;
using Kontorfish.Api.IntegrationTests.Features.Transactions;

namespace Kontorfish.Api.IntegrationTests.Features.RecurringTransactions;

/// <summary>
/// Recurring transactions that refer to their payee by its ID (ADR 0021). For overlapping requests, see
/// <see cref="SimultaneousPayeeTests"/> and <see cref="SimultaneousMergeTests"/>.
/// </summary>
public sealed class RecurringPayeeIdTests(SharedApp sharedApp)
{
    private static DateOnly NextWeek => TransactionsApi.Today.AddDays(7);

    [Fact]
    public async Task An_ID_uses_the_existing_payee_and_every_answer_has_its_ID_and_name()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            await PayeesApi.RecordAsync(browser, account, "Landlord", ct);
            var landlord = await PayeesApi.FindIdAsync(browser, "Landlord", ct);

            var created = await RecurringTransactionsApi.SetUpAsync(
                browser, account, RecurringTransactionsApi.Weekly(landlord, NextWeek), ct);
            var edited = await RecurringTransactionsApi.SetUpAsync(
                browser, account, RecurringTransactionsApi.Weekly("Agency", NextWeek), ct);
            using var saved = await RecurringTransactionsApi.PutAsync(
                browser, edited, RecurringTransactionsApi.Edit(account, landlord, NextWeek), ct);

            Assert.Equal(HttpStatusCode.NoContent, saved.StatusCode);
            foreach (var id in (Guid[])[created, edited])
            {
                Assert.Equal(
                    (landlord, "Landlord"), PayeesApi.PayeeIn(await RecurringTransactionsApi.ReadAsync(browser, id, ct)));
            }

            Assert.Equal(
                [(landlord, "Landlord"), (landlord, "Landlord")],
                (await RecurringTransactionsApi.ListAsync(browser, ct)).Select(PayeesApi.PayeeIn));
            // Editing removed the last mention.
            Assert.Equal(["Landlord"], await PayeesApi.ListAsync(app, ct));
        }
    }

    [Fact]
    public async Task The_same_payee_is_no_change_that_needs_a_choice_even_after_a_rename()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var rule = await RecurringTransactionsApi.SetUpAsync(
                browser, account, RecurringTransactionsApi.Weekly("Landlord", TransactionsApi.Today), ct);
            var landlord = await PayeesApi.FindIdAsync(browser, "Landlord", ct);
            var version = await RecurringTransactionsApi.ReadVersionAsync(browser, rule, ct);
            using var renamed = await PayeesApi.RenameAsync(browser, landlord, "Agency", ct);
            Assert.Equal(HttpStatusCode.NoContent, renamed.StatusCode);

            using var saved = await RecurringTransactionsApi.PutAsync(
                browser, rule, RecurringTransactionsApi.Edit(account, landlord, NextWeek, applyTo: null), ct, version);

            Assert.Equal(HttpStatusCode.NoContent, saved.StatusCode);
            Assert.Equal((landlord, "Agency"), PayeesApi.PayeeIn(await RecurringTransactionsApi.ReadAsync(browser, rule, ct)));
        }
    }

    [Fact]
    public async Task Another_payee_needs_a_choice_and_for_all_also_changes_what_was_created()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var savings = await TransactionsApi.CreateAccountAsync(browser, ct, name: "Savings");
            await PayeesApi.RecordAsync(browser, savings, "Agency", ct);
            var agency = await PayeesApi.FindIdAsync(browser, "Agency", ct);
            var rule = await RecurringTransactionsApi.SetUpAsync(
                browser, account, RecurringTransactionsApi.Weekly("Landlord", TransactionsApi.Today), ct);

            using var asked = await RecurringTransactionsApi.PutAsync(
                browser, rule, RecurringTransactionsApi.Edit(account, agency, NextWeek, applyTo: null), ct);
            Assert.Equal(["""#/applyTo applyTo.missing {"count":1}"""], await InputErrors.ReadAsync(asked, ct));
            using var saved = await RecurringTransactionsApi.PutAsync(
                browser, rule, RecurringTransactionsApi.Edit(account, agency, NextWeek), ct);

            Assert.Equal(HttpStatusCode.NoContent, saved.StatusCode);
            var created = Assert.Single((await TransactionsApi.ReadAsync(browser, account, ct)).Transactions);
            Assert.Equal((agency, "Agency"), PayeesApi.PayeeIn(created));
            Assert.Equal(["Agency"], await PayeesApi.ListAsync(app, ct));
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
            // With a created transaction, so that an accepted ID would lead to the question what the change applies to.
            var edited = await RecurringTransactionsApi.SetUpAsync(
                browser, account, RecurringTransactionsApi.Weekly("Landlord", TransactionsApi.Today), ct);
            await PayeesApi.RecordAsync(other, await TransactionsApi.CreateAccountAsync(other, ct), "Doctor", ct);
            var version = await RecurringTransactionsApi.ReadVersionAsync(browser, edited, ct);

            foreach (var id in (Guid[])[Guid.NewGuid(), await PayeesApi.FindIdAsync(other, "Doctor", ct)])
            {
                using var created = await RecurringTransactionsApi.PostAsync(
                    browser, account, RecurringTransactionsApi.Weekly(id, NextWeek), ct);
                using var saved = await RecurringTransactionsApi.PutAsync(
                    browser, edited, RecurringTransactionsApi.Edit(account, id, NextWeek, applyTo: null), ct);

                foreach (var response in (HttpResponseMessage[])[created, saved])
                {
                    Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
                    Assert.Equal(["#/payeeId payee.unknown {}"], await InputErrors.ReadAsync(response, ct));
                }
            }

            Assert.Equal(version, await RecurringTransactionsApi.ReadVersionAsync(browser, edited, ct));
            Assert.Single(await RecurringTransactionsApi.ListAsync(browser, ct));
            Assert.Equal(["Doctor", "Landlord"], await PayeesApi.ListAsync(app, ct));
        }
    }

    [Theory]
    [InlineData(true, true, false, "#/payeeName payee.idAndName {}")]
    [InlineData(true, false, true, "#/payeeId payee.withOtherAccount {}")]
    [InlineData(false, true, true, "#/payeeName payee.withOtherAccount {}")]
    public async Task Naming_the_payee_in_more_than_one_way_is_rejected(
        bool withId, bool withName, bool withOtherAccount, string error)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var savings = await TransactionsApi.CreateAccountAsync(browser, ct, name: "Savings");
            var edited = await RecurringTransactionsApi.SetUpAsync(
                browser, account, RecurringTransactionsApi.Weekly("Landlord", NextWeek), ct);
            var request = new
            {
                accountId = account,
                amount = -5_000,
                title = "Rent",
                payeeId = withId ? await PayeesApi.FindIdAsync(browser, "Landlord", ct) : (Guid?)null,
                payeeName = withName ? "Agency" : null,
                otherAccountId = withOtherAccount ? savings : (Guid?)null,
                intervalCount = 1,
                intervalUnit = "weeks",
                firstDate = NextWeek,
                nextDate = NextWeek,
                timeZone = "Etc/UTC",
            };

            using var created = await RecurringTransactionsApi.PostAsync(browser, account, request, ct);
            using var saved = await RecurringTransactionsApi.PutAsync(browser, edited, request, ct);

            Assert.Equal([error], await InputErrors.ReadAsync(created, ct));
            Assert.Equal([error], await InputErrors.ReadAsync(saved, ct));
            Assert.Equal(["Landlord"], await PayeesApi.ListAsync(app, ct));
        }
    }
}
