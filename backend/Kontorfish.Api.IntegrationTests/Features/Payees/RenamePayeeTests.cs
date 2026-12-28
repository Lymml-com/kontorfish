using System.Text.Json;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Authentication;
using Kontorfish.Api.IntegrationTests.Features.RecurringTransactions;
using Kontorfish.Api.IntegrationTests.Features.Transactions;

namespace Kontorfish.Api.IntegrationTests.Features.Payees;

public sealed class RenamePayeeTests(SharedApp sharedApp)
{
    [Fact]
    public async Task Everything_that_names_the_payee_shows_its_new_name()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var wallet = await TransactionsApi.CreateAccountAsync(browser, ct);
            var savings = await TransactionsApi.CreateAccountAsync(browser, ct, name: "Savings");
            Guid[] transactions =
                [await PayeesApi.RecordAsync(browser, wallet, "Rwe", ct), await PayeesApi.RecordAsync(browser, savings, "Rwe", ct)];
            var other = await PayeesApi.RecordAsync(browser, wallet, "Edeka", ct);
            var rule = await RecurringTransactionsApi.SetUpAsync(
                browser, wallet, RecurringTransactionsApi.Weekly("Rwe", TransactionsApi.Today.AddDays(1)), ct);
            var id = await PayeesApi.FindIdAsync(browser, "Rwe", ct);

            using var renamed = await PayeesApi.RenameAsync(browser, id, " Rewe ", ct);

            Assert.Equal(HttpStatusCode.NoContent, renamed.StatusCode);
            foreach (var transaction in transactions)
            {
                Assert.Equal("Rewe", await PayeesApi.ReadAsync(browser, transaction, ct));
            }

            Assert.Equal("Rewe", PayeesApi.NameIn(await RecurringTransactionsApi.ReadAsync(browser, rule, ct)));
            Assert.Equal("Edeka", await PayeesApi.ReadAsync(browser, other, ct));
            Assert.Equal(id, await PayeesApi.FindIdAsync(browser, "Rewe", ct));
            var suggested = await browser.GetFromJsonAsync<JsonElement>(new Uri("/api/payees", UriKind.Relative), ct);
            Assert.Equal(["Edeka", "Rewe"], suggested.GetProperty("payees").EnumerateArray().Select(payee => PayeesApi.IdAndNameOf(payee).Name).Order());
        }
    }

    [Fact]
    public async Task A_payee_can_keep_its_name_or_change_only_its_case()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            await PayeesApi.RecordAsync(browser, account, "ökoladen", ct);
            var id = await PayeesApi.FindIdAsync(browser, "ökoladen", ct);

            foreach (var name in (string[])["Ökoladen", "Ökoladen"])
            {
                using var renamed = await PayeesApi.RenameAsync(browser, id, name, ct);
                Assert.Equal(HttpStatusCode.NoContent, renamed.StatusCode);
                Assert.Equal([name], await PayeesApi.ListAsync(app, ct));
            }
        }
    }

    [Fact]
    public async Task A_payee_with_the_name_of_an_Account_stays_a_payee()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var wallet = await TransactionsApi.CreateAccountAsync(browser, ct);
            var savings = await TransactionsApi.CreateAccountAsync(browser, ct, name: "Savings");
            var transaction = await PayeesApi.RecordAsync(browser, wallet, "Bank", ct);

            using var renamed = await PayeesApi.RenameAsync(
                browser, await PayeesApi.FindIdAsync(browser, "Bank", ct), "Savings", ct);

            Assert.Equal(HttpStatusCode.NoContent, renamed.StatusCode);
            var read = await TransactionsApi.ReadTransactionAsync(browser, transaction, ct);
            Assert.Equal("Savings", PayeesApi.NameIn(read));
            Assert.Equal(JsonValueKind.Null, read.GetProperty("otherAccount").ValueKind);
            Assert.Equal(-100, (await TransactionsApi.ReadAsync(browser, wallet, ct)).Account.GetProperty("balance").GetInt64());
            var (account, transactions) = await TransactionsApi.ReadAsync(browser, savings, ct);
            Assert.Equal(0, account.GetProperty("balance").GetInt64());
            Assert.Empty(transactions);
        }
    }

    [Fact]
    public async Task The_name_of_another_payee_is_rejected_and_the_answer_says_which_one_has_it()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            await PayeesApi.RecordAsync(browser, account, "Ökoladen", ct);
            var transaction = await PayeesApi.RecordAsync(browser, account, "Laden", ct);
            var taken = await PayeesApi.FindIdAsync(browser, "Ökoladen", ct);
            var id = await PayeesApi.FindIdAsync(browser, "Laden", ct);
            var versions = await ReadVersionsAsync();

            foreach (var name in (string[])["Ökoladen", " ÖKOLADEN "])
            {
                using var response = await PayeesApi.RenameAsync(browser, id, name, ct);
                Assert.Equal(
                    [$$"""#/name name.takenByPayee {"id":"{{taken}}","name":"Ökoladen"}"""], await InputErrors.ReadAsync(response, ct));
            }

            Assert.Equal(["Laden", "Ökoladen"], await PayeesApi.ListAsync(app, ct));
            Assert.Equal(versions, await ReadVersionsAsync());

            async Task<(uint, uint)> ReadVersionsAsync() =>
                (await PayeesApi.ReadVersionAsync(browser, id, ct), await TransactionsApi.ReadVersionAsync(browser, transaction, ct));
        }
    }

    [Fact]
    public async Task An_empty_or_too_long_name_is_rejected()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            await PayeesApi.RecordAsync(browser, await TransactionsApi.CreateAccountAsync(browser, ct), "Rewe", ct);
            var id = await PayeesApi.FindIdAsync(browser, "Rewe", ct);

            (string? Name, string Error)[] invalidNames =
            [
                (null, "#/name name.missing {}"),
                (" \t ", "#/name name.missing {}"),
                (new string('a', 101), """#/name name.tooLong {"max":100}"""),
            ];
            foreach (var (name, error) in invalidNames)
            {
                using var response = await PayeesApi.RenameAsync(browser, id, name, ct);
                Assert.Equal([error], await InputErrors.ReadAsync(response, ct));
            }

            Assert.Equal(["Rewe"], await PayeesApi.ListAsync(app, ct));
            using var longest = await PayeesApi.RenameAsync(browser, id, $" {new string('a', 100)} ", ct);
            Assert.Equal(HttpStatusCode.NoContent, longest.StatusCode);
        }
    }

    [Fact]
    public async Task An_outdated_version_is_rejected_whatever_the_name_and_new_mentions_do_not_outdate_it()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            await PayeesApi.RecordAsync(browser, account, "Rewe", ct);
            await PayeesApi.RecordAsync(browser, account, "Edeka", ct);
            var id = await PayeesApi.FindIdAsync(browser, "Rewe", ct);
            var version = await PayeesApi.ReadVersionAsync(browser, id, ct);
            await PayeesApi.RecordAsync(browser, account, "Rewe", ct);
            using var saved = await PayeesApi.RenameAsync(browser, id, "Rewe Markt", ct, version);
            Assert.Equal(HttpStatusCode.NoContent, saved.StatusCode);

            foreach (var name in (string[])["Rewe City", " ", "Edeka"])
            {
                using var rejected = await PayeesApi.RenameAsync(browser, id, name, ct, version);
                Assert.Equal(HttpStatusCode.Conflict, rejected.StatusCode);
            }

            Assert.Equal(["Edeka", "Rewe Markt"], await PayeesApi.ListAsync(app, ct));
        }
    }

    [Fact]
    public async Task Forms_that_were_opened_before_can_be_saved_and_keep_the_new_name()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var next = TransactionsApi.Today.AddDays(1);
            var transaction = await PayeesApi.RecordAsync(browser, account, "Rwe", ct);
            var rule = await RecurringTransactionsApi.SetUpAsync(browser, account, RecurringTransactionsApi.Weekly("Rwe", next), ct);
            var payee = await PayeesApi.FindIdAsync(browser, "Rwe", ct);
            var transactionVersion = await TransactionsApi.ReadVersionAsync(browser, transaction, ct);
            var ruleVersion = await RecurringTransactionsApi.ReadVersionAsync(browser, rule, ct);
            using var renamed = await PayeesApi.RenameAsync(browser, payee, "Rewe", ct);
            Assert.Equal(HttpStatusCode.NoContent, renamed.StatusCode);

            HttpResponseMessage[] saved =
            [
                await TransactionsApi.PutAsync(browser, transaction, PayeesApi.Expense(account, payee), ct, transactionVersion),
                await RecurringTransactionsApi.PutAsync(
                    browser, rule, RecurringTransactionsApi.Edit(account, payee, next), ct, ruleVersion),
            ];

            Assert.All(saved, response => Assert.Equal(HttpStatusCode.NoContent, response.StatusCode));
            Assert.Equal((payee, "Rewe"), PayeesApi.PayeeIn(await TransactionsApi.ReadTransactionAsync(browser, transaction, ct)));
            Assert.Equal((payee, "Rewe"), PayeesApi.PayeeIn(await RecurringTransactionsApi.ReadAsync(browser, rule, ct)));
            Assert.Equal(["Rewe"], await PayeesApi.ListAsync(app, ct));
        }
    }

    [Fact]
    public async Task What_was_opened_before_can_be_deleted()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var transaction = await PayeesApi.RecordAsync(browser, account, "Rwe", ct);
            var rule = await RecurringTransactionsApi.SetUpAsync(
                browser, account, RecurringTransactionsApi.Weekly("Rwe", TransactionsApi.Today.AddDays(1)), ct);
            var transactionVersion = await TransactionsApi.ReadVersionAsync(browser, transaction, ct);
            var ruleVersion = await RecurringTransactionsApi.ReadVersionAsync(browser, rule, ct);
            using var renamed = await PayeesApi.RenameAsync(browser, await PayeesApi.FindIdAsync(browser, "Rwe", ct), "Rewe", ct);
            Assert.Equal(HttpStatusCode.NoContent, renamed.StatusCode);

            using var transactionDeleted = await TransactionsApi.DeleteAsync(browser, transaction, ct, transactionVersion);
            using var ruleDeleted = await RecurringTransactionsApi.DeleteAsync(browser, rule, ct, ruleVersion);

            Assert.Equal(
                [HttpStatusCode.NoContent, HttpStatusCode.NoContent], [transactionDeleted.StatusCode, ruleDeleted.StatusCode]);
            Assert.Empty(await PayeesApi.ListAsync(app, ct));
        }
    }

    [Fact]
    public async Task Another_member_of_the_Workspace_can_rename_its_payees()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, admin) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (admin)
        {
            var account = await TransactionsApi.CreateAccountAsync(admin, ct);
            var transaction = await PayeesApi.RecordAsync(admin, account, "Rwe", ct);
            var id = await PayeesApi.FindIdAsync(admin, "Rwe", ct);
            using var member = await OtherUser.SignInAsMemberAsync(app, await PayeesApi.WorkspaceOfAsync(app, account, ct), ct);

            using var renamed = await PayeesApi.RenameAsync(member, id, "Rewe", ct);

            Assert.Equal(HttpStatusCode.NoContent, renamed.StatusCode);
            Assert.Equal("Rewe", await PayeesApi.ReadAsync(admin, transaction, ct));
        }
    }

    [Fact]
    public async Task A_payee_in_another_Users_Workspace_is_as_unknown_as_one_that_does_not_exist()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, admin) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        var (other, _) = await OtherUser.SignInAsync(app, ct);
        using (admin)
        using (other)
        {
            await PayeesApi.RecordAsync(admin, await TransactionsApi.CreateAccountAsync(admin, ct), "Rewe", ct);
            await PayeesApi.RecordAsync(other, await TransactionsApi.CreateAccountAsync(other, ct), "Doctor", ct);
            var othersId = await PayeesApi.FindIdAsync(other, "Doctor", ct);

            foreach (var id in (Guid[])[othersId, Guid.NewGuid()])
            {
                // Invalid input gets no other answer, so that nobody learns what exists.
                foreach (var name in (string[])["Intruder", " "])
                {
                    using var renamed = await PayeesApi.RenameAsync(admin, id, name, ct);
                    Assert.Equal(HttpStatusCode.NotFound, renamed.StatusCode);
                }
            }

            // A name is taken only within a Workspace.
            using var same = await PayeesApi.RenameAsync(other, othersId, "Rewe", ct);
            Assert.Equal(HttpStatusCode.NoContent, same.StatusCode);
        }
    }
}
