using System.Text.Json;
using Kontorfish.Api.Common.Workspaces;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.Authentication;
using Kontorfish.Api.IntegrationTests.Features.RecurringTransactions;
using Kontorfish.Api.IntegrationTests.Features.Transactions;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.IntegrationTests.Features.Payees;

public sealed class MergePayeesTests(SharedApp sharedApp)
{
    [Fact]
    public async Task Everything_that_names_the_payee_moves_to_the_kept_one_and_stays_the_same_otherwise()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var wallet = await TransactionsApi.CreateAccountAsync(browser, ct);
            var savings = await TransactionsApi.CreateAccountAsync(browser, ct, name: "Savings");
            var next = TransactionsApi.Today.AddDays(1);
            Guid[] moved =
            [
                await PayeesApi.RecordAsync(browser, wallet, "Rewe Markt", ct),
                await PayeesApi.RecordAsync(browser, savings, "Rewe Markt", ct),
            ];
            var kept = await PayeesApi.RecordAsync(browser, wallet, "REWE", ct);
            var other = await PayeesApi.RecordAsync(browser, wallet, "Edeka", ct);
            var rule = await RecurringTransactionsApi.SetUpAsync(
                browser, wallet, RecurringTransactionsApi.Weekly("Rewe Markt", next), ct);
            var before = await ReadAllAsync();
            var id = await PayeesApi.FindIdAsync(browser, "Rewe Markt", ct);
            var keptId = await PayeesApi.FindIdAsync(browser, "REWE", ct);

            using var merged = await PayeesApi.MergeAsync(browser, id, keptId, ct);

            Assert.Equal(HttpStatusCode.NoContent, merged.StatusCode);
            Assert.Equal(
                before.Select(text => text
                    .Replace("\"Rewe Markt\"", "\"REWE\"", StringComparison.Ordinal)
                    .Replace($"{id}", $"{keptId}", StringComparison.Ordinal)),
                await ReadAllAsync());
            Assert.Equal([("Edeka", 1, 0), ("REWE", 3, 1)], await PayeesApi.ListWithMentionsAsync(browser, ct));
            Assert.Equal(keptId, await PayeesApi.FindIdAsync(browser, "REWE", ct));
            var suggested = await browser.GetFromJsonAsync<JsonElement>(new Uri("/api/payees", UriKind.Relative), ct);
            Assert.Equal(["Edeka", "REWE"], suggested.GetProperty("payees").EnumerateArray().Select(payee => PayeesApi.IdAndNameOf(payee).Name).Order());
            using var gone = await PayeesApi.GetPayeeAsync(browser, id, ct);
            Assert.Equal(HttpStatusCode.NotFound, gone.StatusCode);

            // Everything but the versions, which change.
            async Task<List<string>> ReadAllAsync()
            {
                List<JsonElement> all = [await RecurringTransactionsApi.ReadAsync(browser, rule, ct)];
                foreach (var transaction in (Guid[])[.. moved, kept, other])
                {
                    all.Add(await TransactionsApi.ReadTransactionAsync(browser, transaction, ct));
                }

                return [.. all.Select(read => string.Join(
                    ", ", read.EnumerateObject().Where(field => field.Name != "version").Select(field => $"{field}")))];
            }
        }
    }

    [Fact]
    public async Task The_old_name_creates_a_new_payee_afterwards()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser, account, id, kept) = await SetUpAsync(ct);
        using (browser)
        {
            using var merged = await PayeesApi.MergeAsync(browser, id, kept, ct);
            Assert.Equal(HttpStatusCode.NoContent, merged.StatusCode);

            await PayeesApi.RecordAsync(browser, account, "rwe", ct);

            Assert.Equal([("Rewe", 2, 0), ("rwe", 1, 0)], await PayeesApi.ListWithMentionsAsync(browser, ct));
        }
    }

    [Fact]
    public async Task Forms_that_were_opened_before_are_outdated()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser, account, id, kept) = await SetUpAsync(ct);
        using (browser)
        {
            var next = TransactionsApi.Today.AddDays(1);
            var transaction = await PayeesApi.RecordAsync(browser, account, "Rwe", ct);
            var rule = await RecurringTransactionsApi.SetUpAsync(browser, account, RecurringTransactionsApi.Weekly("Rwe", next), ct);
            var transactionVersion = await TransactionsApi.ReadVersionAsync(browser, transaction, ct);
            var ruleVersion = await RecurringTransactionsApi.ReadVersionAsync(browser, rule, ct);
            using var merged = await PayeesApi.MergeAsync(browser, id, kept, ct);
            Assert.Equal(HttpStatusCode.NoContent, merged.StatusCode);

            HttpResponseMessage[] rejected =
            [
                await TransactionsApi.PutAsync(browser, transaction, PayeesApi.Expense(account, "Rwe"), ct, transactionVersion),
                await TransactionsApi.DeleteAsync(browser, transaction, ct, transactionVersion),
                await RecurringTransactionsApi.PutAsync(
                    browser, rule, RecurringTransactionsApi.Edit(account, "Rwe", next), ct, ruleVersion),
                await RecurringTransactionsApi.DeleteAsync(browser, rule, ct, ruleVersion),
            ];

            Assert.All(rejected, response => Assert.Equal(HttpStatusCode.Conflict, response.StatusCode));
            Assert.Equal(["Rewe"], await PayeesApi.ListAsync(app, ct));
        }
    }

    [Fact]
    public async Task An_outdated_version_of_either_payee_is_rejected_and_new_mentions_do_not_outdate_it()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser, account, id, kept) = await SetUpAsync(ct);
        using (browser)
        {
            var version = await PayeesApi.ReadVersionAsync(browser, id, ct);
            var keptVersion = await PayeesApi.ReadVersionAsync(browser, kept, ct);
            foreach (var payee in (Guid[])[id, kept])
            {
                // Saving the same name counts as a change, too.
                var name = payee == id ? "Rwe" : "Rewe";
                using var renamed = await PayeesApi.RenameAsync(browser, payee, name, ct);
                Assert.Equal(HttpStatusCode.NoContent, renamed.StatusCode);
            }

            HttpResponseMessage[] rejected =
            [
                await PayeesApi.MergeAsync(browser, id, kept, ct, version: version),
                await PayeesApi.MergeAsync(browser, id, kept, ct, keptVersion: keptVersion),
                await PayeesApi.MergeAsync(browser, id, id, ct, version: version),
            ];
            Assert.All(rejected, response => Assert.Equal(HttpStatusCode.Conflict, response.StatusCode));
            Assert.Equal([("Rewe", 1, 0), ("Rwe", 1, 0)], await PayeesApi.ListWithMentionsAsync(browser, ct));

            version = await PayeesApi.ReadVersionAsync(browser, id, ct);
            keptVersion = await PayeesApi.ReadVersionAsync(browser, kept, ct);
            await PayeesApi.RecordAsync(browser, account, "Rwe", ct);
            await PayeesApi.RecordAsync(browser, account, "Rewe", ct);
            using var merged = await PayeesApi.MergeAsync(browser, id, kept, ct, version, keptVersion);
            Assert.Equal(HttpStatusCode.NoContent, merged.StatusCode);
            Assert.Equal([("Rewe", 4, 0)], await PayeesApi.ListWithMentionsAsync(browser, ct));
        }
    }

    [Fact]
    public async Task Another_member_of_the_Workspace_can_merge_its_payees()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, admin, account, id, kept) = await SetUpAsync(ct);
        using (admin)
        {
            using var member = await OtherUser.SignInAsMemberAsync(app, await PayeesApi.WorkspaceOfAsync(app, account, ct), ct);

            using var merged = await PayeesApi.MergeAsync(member, id, kept, ct);

            Assert.Equal(HttpStatusCode.NoContent, merged.StatusCode);
            Assert.Equal([("Rewe", 2, 0)], await PayeesApi.ListWithMentionsAsync(admin, ct));
        }
    }

    [Fact]
    public async Task A_payee_cannot_be_merged_into_itself()
    {
        var ct = TestContext.Current.CancellationToken;
        var (_, browser, _, id, _) = await SetUpAsync(ct);
        using (browser)
        {
            using var rejected = await PayeesApi.MergeAsync(browser, id, id, ct);

            Assert.Equal(["#/keptPayeeId keptPayee.same {}"], await InputErrors.ReadAsync(rejected, ct));
            Assert.Equal([("Rewe", 1, 0), ("Rwe", 1, 0)], await PayeesApi.ListWithMentionsAsync(browser, ct));
        }
    }

    [Fact]
    public async Task A_payee_cannot_be_merged_with_one_of_another_Workspace()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser, _, id, _) = await SetUpAsync(ct);
        var (other, othersWorkspace) = await OtherUser.SignInAsync(app, ct);
        using (browser)
        using (other)
        {
            await PayeesApi.RecordAsync(other, await TransactionsApi.CreateAccountAsync(other, ct), "Doctor", ct);
            var othersId = await PayeesApi.FindIdAsync(other, "Doctor", ct);
            var othersVersion = await PayeesApi.ReadVersionAsync(other, othersId, ct);

            // Out of reach, it is as unknown as one that doesn't exist, whichever of the two it is.
            foreach (var unknown in (Guid[])[othersId, Guid.NewGuid()])
            {
                using var into = await PayeesApi.MergeAsync(browser, id, unknown, ct, keptVersion: othersVersion);
                using var from = await PayeesApi.MergeAsync(browser, unknown, id, ct, version: othersVersion);
                using var itself = await PayeesApi.MergeAsync(browser, unknown, unknown, ct, othersVersion, othersVersion);
                Assert.All([into, from, itself], response => Assert.Equal(HttpStatusCode.NotFound, response.StatusCode));
            }

            await using (var db = await Database.OpenAsync(app, ct))
            {
                var user = await db.WorkspaceMembers.Where(m => m.WorkspaceId != othersWorkspace).Select(m => m.UserId).SingleAsync(ct);
                db.Add(new WorkspaceMember { WorkspaceId = othersWorkspace, UserId = user });
                await db.SaveChangesAsync(ct);
            }

            // Also if the User is a member of both.
            using var rejected = await PayeesApi.MergeAsync(browser, id, othersId, ct);
            Assert.Equal(["#/keptPayeeId keptPayee.otherWorkspace {}"], await InputErrors.ReadAsync(rejected, ct));
            Assert.Equal(["Doctor", "Rewe", "Rwe"], await PayeesApi.ListAsync(app, ct));
        }
    }

    /// <summary>An Account with one transaction for each of the payees "Rwe" and "Rewe", which is to be kept.</summary>
    private async Task<(DistributedApplication App, HttpClient Browser, Guid Account, Guid Payee, Guid Kept)> SetUpAsync(
        CancellationToken ct)
    {
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        var account = await TransactionsApi.CreateAccountAsync(browser, ct);
        await PayeesApi.RecordAsync(browser, account, "Rwe", ct);
        await PayeesApi.RecordAsync(browser, account, "Rewe", ct);
        return (
            app,
            browser,
            account,
            await PayeesApi.FindIdAsync(browser, "Rwe", ct),
            await PayeesApi.FindIdAsync(browser, "Rewe", ct));
    }
}
