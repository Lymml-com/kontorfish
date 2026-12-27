using Kontorfish.Api.IntegrationTests.Features.Authentication;
using Kontorfish.Api.IntegrationTests.Features.Transactions;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.IntegrationTests.Features.Accounts;

public sealed class EditAccountTests(SharedApp sharedApp)
{
    [Fact]
    public async Task Changes_only_the_name_and_type()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            await AccountsApi.CreateAccountAsync(browser, "Savings", ct);
            await AccountsApi.CreateAccountAsync(browser, "Wallet", ct);
            var id = await AccountsApi.FindIdAsync(browser, "Wallet", ct);

            using var response = await AccountsApi.PutAccountAsync(browser, id, new { name = "  Visa ", type = "creditCard", currency = "USD" }, ct);

            Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
            var account = await AccountsApi.ReadAccountAsync(browser, id, ct);
            Assert.Equal(id, account.GetProperty("id").GetGuid());
            Assert.Equal("Visa", account.GetProperty("name").GetString());
            Assert.Equal("creditCard", account.GetProperty("type").GetString());
            Assert.Equal("EUR", account.GetProperty("currency").GetString());
            Assert.Equal(["Savings", "Visa"], await AccountsApi.ListNamesAsync(browser, ct));
        }
    }

    [Fact]
    public async Task Invalid_names_and_types_are_rejected()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            await AccountsApi.CreateAccountAsync(browser, "Wallet", ct);
            var id = await AccountsApi.FindIdAsync(browser, "Wallet", ct);

            (string? Name, string Error)[] invalidNames =
            [
                (null, "#/name name.missing {}"),
                (" \t ", "#/name name.missing {}"),
                (new string('a', 101), """#/name name.tooLong {"max":100}"""),
            ];
            foreach (var (name, error) in invalidNames)
            {
                using var response = await AccountsApi.PutAccountAsync(browser, id, new { name, type = "cash" }, ct);
                Assert.Equal([error], await InputErrors.ReadAsync(response, ct));
            }

            foreach (var account in (object[])[new { name = "Unknown", type = "loan" }, new { name = "Missing" }])
            {
                using var response = await AccountsApi.PutAccountAsync(browser, id, account, ct);
                Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            }

            var unchanged = await AccountsApi.ReadAccountAsync(browser, id, ct);
            Assert.Equal("Wallet", unchanged.GetProperty("name").GetString());
            Assert.Equal("checking", unchanged.GetProperty("type").GetString());
        }
    }

    [Fact]
    public async Task A_name_that_another_Account_in_the_Workspace_has_is_rejected()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            await AccountsApi.CreateAccountAsync(browser, "Öl", ct);
            await AccountsApi.CreateAccountAsync(browser, "Wallet", ct);
            var id = await AccountsApi.FindIdAsync(browser, "Wallet", ct);

            foreach (var name in (string[])["Öl", " öl "])
            {
                using var response = await AccountsApi.PutAccountAsync(browser, id, new { name, type = "cash" }, ct);
                Assert.Equal(["#/name name.taken {}"], await InputErrors.ReadAsync(response, ct));
            }

            var unchanged = await AccountsApi.ReadAccountAsync(browser, id, ct);
            Assert.Equal("Wallet", unchanged.GetProperty("name").GetString());
            Assert.Equal("checking", unchanged.GetProperty("type").GetString());
        }
    }

    [Theory]
    [InlineData("Wallet")]
    [InlineData("WALLET")]
    public async Task An_Account_can_keep_its_name_or_change_only_its_case(string name)
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            await AccountsApi.CreateAccountAsync(browser, "Wallet", ct);
            var id = await AccountsApi.FindIdAsync(browser, "Wallet", ct);

            using var response = await AccountsApi.PutAccountAsync(browser, id, new { name, type = "cash" }, ct);

            Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
            var account = await AccountsApi.ReadAccountAsync(browser, id, ct);
            Assert.Equal(name, account.GetProperty("name").GetString());
            Assert.Equal("cash", account.GetProperty("type").GetString());
        }
    }

    [Fact]
    public async Task An_edit_to_a_name_that_an_overlapping_request_takes_is_rejected()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            await AccountsApi.CreateAccountAsync(browser, "Wallet", ct);
            await AccountsApi.CreateAccountAsync(browser, "Savings", ct);
            var wallet = await AccountsApi.FindIdAsync(browser, "Wallet", ct);
            var savings = await AccountsApi.FindIdAsync(browser, "Savings", ct);

            await using var db = await Database.OpenAsync(app, ct);
            await using var renaming = await db.Database.BeginTransactionAsync(ct);
            await db.Accounts.Where(a => a.Id == savings)
                .ExecuteUpdateAsync(update => update.SetProperty(a => a.Name, "Purse"), ct);
            var editing = AccountsApi.PutAccountAsync(browser, wallet, new { name = "purse", type = "cash" }, ct);
            await Task.Delay(TimeSpan.FromMilliseconds(500), ct);
            Assert.False(editing.IsCompleted);
            await renaming.CommitAsync(ct);
            using var edited = await editing;

            Assert.Equal(["#/name name.taken {}"], await InputErrors.ReadAsync(edited, ct));
            Assert.Equal(["Purse", "Wallet"], await AccountsApi.ListNamesAsync(browser, ct));
        }
    }

    [Fact]
    public async Task An_edit_of_an_outdated_version_is_rejected_whatever_the_input()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            await AccountsApi.CreateAccountAsync(browser, "Wallet", ct);
            var id = await AccountsApi.FindIdAsync(browser, "Wallet", ct);
            var outdated = await AccountsApi.ReadVersionAsync(browser, id, ct);
            using var saved = await AccountsApi.PutAccountAsync(browser, id, new { name = "Visa", type = "creditCard" }, ct, outdated);
            Assert.Equal(HttpStatusCode.NoContent, saved.StatusCode);

            foreach (var name in (string[])["Purse", " "])
            {
                using var rejected = await AccountsApi.PutAccountAsync(browser, id, new { name, type = "cash" }, ct, outdated);
                Assert.Equal(HttpStatusCode.Conflict, rejected.StatusCode);
            }

            using var without = await browser.PutAsJsonAsync($"/api/accounts/{id}", new { name = "Purse", type = "cash" }, ct);
            Assert.Equal(HttpStatusCode.BadRequest, without.StatusCode);
            var unchanged = await AccountsApi.ReadAccountAsync(browser, id, ct);
            Assert.Equal("Visa", unchanged.GetProperty("name").GetString());
            Assert.Equal("creditCard", unchanged.GetProperty("type").GetString());
        }
    }

    [Fact]
    public async Task Only_the_first_of_several_edits_of_the_same_version_is_saved()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            string[] types = ["checking", "savings", "creditCard", "cash"];
            await AccountsApi.CreateAccountAsync(browser, types[0], ct);
            var id = await AccountsApi.FindIdAsync(browser, types[0], ct);

            for (var round = 0; round < 10; round++)
            {
                var version = await AccountsApi.ReadVersionAsync(browser, id, ct);
                // The first one can leave everything as it is, which still counts as a change.
                var saved = await Task.WhenAll(types.Select(
                    type => AccountsApi.PutAccountAsync(browser, id, new { name = type, type }, ct, version)));

                var winner = Assert.Single(types.Zip(saved), edit => edit.Second.StatusCode == HttpStatusCode.NoContent).First;
                Assert.Equal(types.Length - 1, saved.Count(response => response.StatusCode == HttpStatusCode.Conflict));
                var account = await AccountsApi.ReadAccountAsync(browser, id, ct);
                Assert.Equal(winner, account.GetProperty("name").GetString());
                Assert.Equal(winner, account.GetProperty("type").GetString());
            }
        }
    }

    [Fact]
    public async Task An_edit_that_waits_for_another_change_is_rejected()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            await AccountsApi.CreateAccountAsync(browser, "Wallet", ct);
            var id = await AccountsApi.FindIdAsync(browser, "Wallet", ct);
            var version = await AccountsApi.ReadVersionAsync(browser, id, ct);

            await using var db = await Database.OpenAsync(app, ct);
            await using var renaming = await db.Database.BeginTransactionAsync(ct);
            await db.Accounts.Where(a => a.Id == id).ExecuteUpdateAsync(update => update.SetProperty(a => a.Name, "Purse"), ct);
            var editing = AccountsApi.PutAccountAsync(browser, id, new { name = "Wallet", type = "cash" }, ct, version);
            await Task.Delay(TimeSpan.FromMilliseconds(500), ct);
            Assert.False(editing.IsCompleted);
            await renaming.CommitAsync(ct);
            using var edited = await editing;

            Assert.Equal(HttpStatusCode.Conflict, edited.StatusCode);
            var account = await AccountsApi.ReadAccountAsync(browser, id, ct);
            Assert.Equal("Purse", account.GetProperty("name").GetString());
            Assert.Equal("checking", account.GetProperty("type").GetString());
        }
    }

    [Fact]
    public async Task What_happens_in_an_Account_does_not_make_its_version_outdated()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var id = await TransactionsApi.CreateAccountAsync(browser, ct);
            var version = await AccountsApi.ReadVersionAsync(browser, id, ct);
            await TransactionsApi.RecordAsync(browser, id, "Coffee", -350, new DateOnly(2026, 12, 1), ct);

            using var saved = await AccountsApi.PutAccountAsync(browser, id, new { name = "Purse", type = "cash" }, ct, version);

            Assert.Equal(HttpStatusCode.NoContent, saved.StatusCode);
        }
    }

    [Fact]
    public async Task An_Account_in_another_Users_Workspace_is_as_unknown_as_one_that_does_not_exist()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, admin) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        var (other, _) = await OtherUser.SignInAsync(app, ct);
        using (admin)
        using (other)
        {
            await AccountsApi.CreateAccountAsync(other, "Other's", ct);
            var othersId = await AccountsApi.FindIdAsync(other, "Other's", ct);

            object[] attempts =
            [
                new { name = "Intruder", type = "cash" },
                new { name = " ", type = "cash" },
            ];
            foreach (var id in (Guid[])[othersId, Guid.NewGuid()])
            {
                // Invalid input gets no other answer, so that nobody learns what exists.
                foreach (var account in attempts)
                {
                    using var saved = await AccountsApi.PutAccountAsync(admin, id, account, ct);
                    Assert.Equal(HttpStatusCode.NotFound, saved.StatusCode);
                }
            }

            var unchanged = await AccountsApi.ReadAccountAsync(other, othersId, ct);
            Assert.Equal("Other's", unchanged.GetProperty("name").GetString());
        }
    }
}
