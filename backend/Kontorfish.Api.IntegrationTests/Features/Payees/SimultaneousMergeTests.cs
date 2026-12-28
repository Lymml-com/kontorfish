using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.IntegrationTests.Features.Accounts;
using Kontorfish.Api.IntegrationTests.Features.RecurringTransactions;
using Kontorfish.Api.IntegrationTests.Features.Transactions;
using Microsoft.EntityFrameworkCore;
using static Kontorfish.Api.IntegrationTests.Features.Payees.OverlappingRequests;

namespace Kontorfish.Api.IntegrationTests.Features.Payees;

/// <summary>
/// Requests that overlap with merging "Rwe" into "Rewe". As in <see cref="SimultaneousRenameTests"/>, a test holds a row that
/// the first request needs next until the second one waits, too. A merge that waits for its payee has all its locks and has
/// already moved everything.
/// </summary>
public sealed class SimultaneousMergeTests(SharedApp sharedApp)
{
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task A_mention_that_is_added_first_is_moved_too(bool recurring)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser, account, payee, kept) = await SetUpAsync(ct);
        using (browser)
        {
            await using var holder = await Database.OpenAsync(app, ct);
            await using var holding = await HoldPayeesAsync(holder, app, account, ct);
            var naming = NameAsync(browser, account, "rwe", recurring, ct);
            await holder.UntilWaitingAsync(ct, naming);
            var merging = PayeesApi.MergeAsync(browser, payee, kept, ct);
            await holder.UntilWaitingAsync(ct, naming, merging);
            await holding.CommitAsync(ct);

            Assert.Equal([HttpStatusCode.Created, HttpStatusCode.NoContent], await StatusesAsync(naming, merging));
            Assert.Equal([recurring ? ("Rewe", 2, 1) : ("Rewe", 3, 0)], await PayeesApi.ListWithMentionsAsync(browser, ct));
        }
    }

    [Theory]
    [InlineData("Rewe", false)]
    [InlineData("Rewe", true)]
    [InlineData("Rwe", false)]
    [InlineData("Rwe", true)]
    public async Task A_mention_that_is_added_during_a_merge_names_the_kept_payee_or_creates_the_other_one_again(
        string name, bool recurring)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser, account, payee, kept) = await SetUpAsync(ct);
        using (browser)
        {
            await using var holder = await Database.OpenAsync(app, ct);
            await using var holding = await HoldPayeeAsync(holder, payee, ct);
            var merging = PayeesApi.MergeAsync(browser, payee, kept, ct);
            await holder.UntilWaitingAsync(ct, merging);
            var naming = NameAsync(browser, account, name, recurring, ct);
            await holder.UntilWaitingAsync(ct, merging, naming);
            await holding.CommitAsync(ct);

            Assert.Equal([HttpStatusCode.NoContent, HttpStatusCode.Created], await StatusesAsync(merging, naming));
            var (transactions, rules) = recurring ? (0, 1) : (1, 0);
            Assert.Equal(
                name == "Rewe" ? [("Rewe", 2 + transactions, rules)] : [("Rewe", 2, 0), ("Rwe", transactions, rules)],
                await PayeesApi.ListWithMentionsAsync(browser, ct));
        }
    }

    [Theory]
    [InlineData(true, false)]
    [InlineData(false, false)]
    [InlineData(true, true)]
    [InlineData(false, true)]
    public async Task What_is_saved_by_ID_before_a_merge_is_moved_too(bool creates, bool recurring)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser, account, payee, kept) = await SetUpAsync(ct);
        using (browser)
        {
            var edited = await IdOfAsync(NameAsync(browser, account, "Edeka", recurring, ct), ct);
            await using var holder = await Database.OpenAsync(app, ct);
            await using var holding = await HoldPayeesAsync(holder, app, account, ct);
            var saving = SaveByIdAsync(browser, account, payee, creates ? null : edited, recurring, ct);
            await holder.UntilWaitingAsync(ct, saving);
            var merging = PayeesApi.MergeAsync(browser, payee, kept, ct);
            await holder.UntilWaitingAsync(ct, saving, merging);
            await holding.CommitAsync(ct);

            Assert.Equal(
                [creates ? HttpStatusCode.Created : HttpStatusCode.NoContent, HttpStatusCode.NoContent],
                await StatusesAsync(saving, merging));
            (string?, int, int) edeka = recurring ? ("Edeka", 0, 1) : ("Edeka", 1, 0);
            Assert.Equal(
                [.. creates ? [edeka] : Array.Empty<(string?, int, int)>(), recurring ? ("Rewe", 2, 1) : ("Rewe", 3, 0)],
                await PayeesApi.ListWithMentionsAsync(browser, ct));
        }
    }

    [Theory]
    [InlineData(true, false)]
    [InlineData(false, false)]
    [InlineData(true, true)]
    [InlineData(false, true)]
    public async Task Saving_by_ID_during_a_merge_is_rejected_because_the_payee_is_gone(bool creates, bool recurring)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser, account, payee, kept) = await SetUpAsync(ct);
        using (browser)
        {
            var edited = await IdOfAsync(NameAsync(browser, account, "Edeka", recurring, ct), ct);
            await using var holder = await Database.OpenAsync(app, ct);
            await using var holding = await HoldPayeeAsync(holder, payee, ct);
            var merging = PayeesApi.MergeAsync(browser, payee, kept, ct);
            await holder.UntilWaitingAsync(ct, merging);
            var saving = SaveByIdAsync(browser, account, payee, creates ? null : edited, recurring, ct);
            await holder.UntilWaitingAsync(ct, merging, saving);
            await holding.CommitAsync(ct);

            Assert.Equal([HttpStatusCode.NoContent], await StatusesAsync(merging));
            using var rejected = await saving;
            Assert.Equal(["#/payeeId payee.unknown {}"], await InputErrors.ReadAsync(rejected, ct));
            Assert.Equal(
                [recurring ? ("Edeka", 0, 1) : ("Edeka", 1, 0), ("Rewe", 2, 0)], await PayeesApi.ListWithMentionsAsync(browser, ct));
        }
    }

    [Theory]
    [InlineData(null, "Rwe", false)]
    [InlineData(null, "Rwe", true)]
    [InlineData("Rwe", "Edeka", false)]
    [InlineData("Rwe", "Edeka", true)]
    [InlineData("Rwe", "Rwe", false)]
    [InlineData("Rwe", "Rwe", true)]
    [InlineData("Rwe", "Rewe", false)]
    [InlineData("Rwe", "Rewe", true)]
    [InlineData("Rewe", "Rwe", false)]
    [InlineData("Rewe", "Rwe", true)]
    public async Task An_edit_that_comes_first_is_saved_and_the_merge_follows(string? before, string after, bool recurring)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser, account, payee, kept) = await SetUpAsync(ct);
        using (browser)
        {
            var edited = await IdOfAsync(NameAsync(browser, account, before, recurring, ct), ct);
            await using var holder = await Database.OpenAsync(app, ct);
            await using var holding = await HoldPayeesAsync(holder, app, account, ct);
            var editing = EditAsync(browser, account, edited, after, recurring, ct);
            await holder.UntilWaitingAsync(ct, editing);
            var merging = PayeesApi.MergeAsync(browser, payee, kept, ct);
            await holder.UntilWaitingAsync(ct, editing, merging);
            await holding.CommitAsync(ct);

            Assert.Equal([HttpStatusCode.NoContent, HttpStatusCode.NoContent], await StatusesAsync(editing, merging));
            var (transactions, rules) = recurring ? (0, 1) : (1, 0);
            Assert.Equal(
                after == "Edeka" ? [("Edeka", transactions, rules), ("Rewe", 2, 0)] : [("Rewe", 2 + transactions, rules)],
                await PayeesApi.ListWithMentionsAsync(browser, ct));
        }
    }

    [Theory]
    [InlineData(false, false)]
    [InlineData(false, true)]
    [InlineData(true, false)]
    [InlineData(true, true)]
    public async Task An_edit_or_deletion_of_what_the_merge_moves_is_outdated(bool deletes, bool recurring)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser, account, payee, kept) = await SetUpAsync(ct);
        using (browser)
        {
            var mention = await IdOfAsync(NameAsync(browser, account, "Rwe", recurring, ct), ct);
            await using var holder = await Database.OpenAsync(app, ct);
            await using var holding = await HoldPayeeAsync(holder, payee, ct);
            var merging = PayeesApi.MergeAsync(browser, payee, kept, ct);
            await holder.UntilWaitingAsync(ct, merging);
            var changing = deletes
                ? DeleteAsync(browser, mention, recurring, ct)
                : EditAsync(browser, account, mention, "Rwe", recurring, ct);
            await holder.UntilWaitingAsync(ct, merging, changing);
            await holding.CommitAsync(ct);

            Assert.Equal([HttpStatusCode.NoContent, HttpStatusCode.Conflict], await StatusesAsync(merging, changing));
            Assert.Equal([recurring ? ("Rewe", 2, 1) : ("Rewe", 3, 0)], await PayeesApi.ListWithMentionsAsync(browser, ct));
        }
    }

    /// <summary>The merge doesn't change what named the kept payee before, so it can still be edited and deleted.</summary>
    [Theory]
    [InlineData(null, false)]
    [InlineData(null, true)]
    [InlineData("Rwe", false)]
    [InlineData("Rwe", true)]
    public async Task The_kept_payee_can_lose_its_only_other_mention_during_the_merge(string? newPayee, bool recurring)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            await PayeesApi.RecordAsync(browser, account, "Rwe", ct);
            var only = await IdOfAsync(NameAsync(browser, account, "Rewe", recurring, ct), ct);
            var payee = await PayeesApi.FindIdAsync(browser, "Rwe", ct);
            var kept = await PayeesApi.FindIdAsync(browser, "Rewe", ct);
            await using var holder = await Database.OpenAsync(app, ct);
            await using var holding = await HoldPayeeAsync(holder, payee, ct);
            var merging = PayeesApi.MergeAsync(browser, payee, kept, ct);
            await holder.UntilWaitingAsync(ct, merging);
            var changing = newPayee is null
                ? DeleteAsync(browser, only, recurring, ct)
                : EditAsync(browser, account, only, newPayee, recurring, ct);
            await holder.UntilWaitingAsync(ct, merging, changing);
            await holding.CommitAsync(ct);

            Assert.Equal([HttpStatusCode.NoContent, HttpStatusCode.NoContent], await StatusesAsync(merging, changing));
            var (transactions, rules) = recurring ? (0, 1) : (1, 0);
            Assert.Equal(
                newPayee is null ? [("Rewe", 1, 0)] : [("Rewe", 1, 0), ("Rwe", transactions, rules)],
                await PayeesApi.ListWithMentionsAsync(browser, ct));
        }
    }

    [Theory]
    [InlineData("Rwe", false)]
    [InlineData("Rwe", true)]
    [InlineData("Rewe", false)]
    [InlineData("Rewe", true)]
    public async Task Nothing_is_merged_if_the_last_mention_of_either_payee_is_deleted_first(string name, bool recurring)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            var other = name == "Rwe" ? "Rewe" : "Rwe";
            var last = await IdOfAsync(NameAsync(browser, account, name, recurring, ct), ct);
            await PayeesApi.RecordAsync(browser, account, other, ct);
            var payee = await PayeesApi.FindIdAsync(browser, "Rwe", ct);
            var kept = await PayeesApi.FindIdAsync(browser, "Rewe", ct);
            await using var holder = await Database.OpenAsync(app, ct);
            await using var holding = await HoldPayeesAsync(holder, app, account, ct);
            var deleting = DeleteAsync(browser, last, recurring, ct);
            await holder.UntilWaitingAsync(ct, deleting);
            var merging = PayeesApi.MergeAsync(browser, payee, kept, ct);
            await holder.UntilWaitingAsync(ct, deleting, merging);
            await holding.CommitAsync(ct);

            Assert.Equal([HttpStatusCode.NoContent, HttpStatusCode.NotFound], await StatusesAsync(deleting, merging));
            Assert.Equal([(other, 1, 0)], await PayeesApi.ListWithMentionsAsync(browser, ct));
        }
    }

    [Fact]
    public async Task What_the_worker_creates_first_is_moved_too()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser, account, payee, kept) = await SetUpAsync(ct);
        using (browser)
        {
            var rule = await IdOfAsync(NameAsync(browser, account, "Rwe", true, ct), ct);
            await using var worker = await Database.OpenAsync(app, ct);
            await using var creating = await worker.Database.BeginTransactionAsync(ct);
            await CreateDueTodayAsync(worker, rule, ct);
            var merging = PayeesApi.MergeAsync(browser, payee, kept, ct);
            await worker.UntilWaitingAsync(ct, merging);
            await creating.CommitAsync(ct);

            Assert.Equal([HttpStatusCode.NoContent], await StatusesAsync(merging));
            Assert.Equal([("Rewe", 3, 1)], await PayeesApi.ListWithMentionsAsync(browser, ct));
        }
    }

    [Fact]
    public async Task What_the_worker_creates_during_a_merge_is_created_once_for_the_kept_payee()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser, account, payee, kept) = await SetUpAsync(ct);
        using (browser)
        {
            var rule = await IdOfAsync(NameAsync(browser, account, "Rwe", true, ct), ct);
            await using var holder = await Database.OpenAsync(app, ct);
            await using var holding = await HoldPayeeAsync(holder, payee, ct);
            var merging = PayeesApi.MergeAsync(browser, payee, kept, ct);
            await holder.UntilWaitingAsync(ct, merging);
            await using var worker = await Database.OpenAsync(app, ct);
            await using var creating = await worker.Database.BeginTransactionAsync(ct);
            var due = CreateDueTodayAsync(worker, rule, ct);
            await holder.UntilWaitingAsync(ct, merging, due);
            await holding.CommitAsync(ct);
            await due;
            await creating.CommitAsync(ct);

            Assert.Equal([HttpStatusCode.NoContent], await StatusesAsync(merging));
            Assert.Equal([("Rewe", 3, 1)], await PayeesApi.ListWithMentionsAsync(browser, ct));
        }
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task A_mention_that_is_added_and_in_use_again_while_the_merge_waits_does_not_block_it(bool recurring)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser, account, payee, kept) = await SetUpAsync(ct);
        using (browser)
        {
            // The merge has already looked for mentions when it waits for this one.
            var known = await PayeesApi.RecordAsync(browser, account, "Rwe", ct);
            await using var holder = await Database.OpenAsync(app, ct);
            await using var holding = await holder.Database.BeginTransactionAsync(ct);
            await holder.LockSidesAsync(known, ct);
            var merging = PayeesApi.MergeAsync(browser, payee, kept, ct);
            await holder.UntilWaitingAsync(ct, merging);
            var late = await IdOfAsync(NameAsync(browser, account, "Rwe", recurring, ct), ct);

            // What an edit or the worker does: it locks what it changes, and an edit then needs the payees.
            await using var user = await Database.OpenAsync(app, ct);
            await using var changing = await user.Database.BeginTransactionAsync(ct);
            if (recurring)
            {
                await CreateDueTodayAsync(user, late, ct);
            }
            else
            {
                await user.LockSidesAsync(late, ct);
            }

            await holding.CommitAsync(ct);
            await user.UntilWaitingAsync(ct, merging);
            await user.LockPayeesOfAccountAsync(account, ct);
            await changing.CommitAsync(ct);

            Assert.Equal([HttpStatusCode.NoContent], await StatusesAsync(merging));
            Assert.Equal([recurring ? ("Rewe", 4, 1) : ("Rewe", 4, 0)], await PayeesApi.ListWithMentionsAsync(browser, ct));
        }
    }

    [Fact]
    public async Task Deleting_a_recurring_transaction_whose_transactions_name_the_payee_does_not_block_the_merge()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser, account, payee, kept) = await SetUpAsync(ct);
        using (browser)
        {
            var rule = await IdOfAsync(NameAsync(browser, account, "Landlord", true, ct), ct);
            await using var holder = await Database.OpenAsync(app, ct);
            await using (var creating = await holder.Database.BeginTransactionAsync(ct))
            {
                await CreateDueAsync(holder, rule, TransactionsApi.Today.AddDays(-14), ct);
                await creating.CommitAsync(ct);
            }

            holder.ChangeTracker.Clear();
            Guid[] created = [.. (await holder.CreatedBy(rule).Select(t => t.Id).ToListAsync(ct)).Order()];
            Assert.Equal(3, created.Length);
            // The merge locks them by ID. The database would unlink them in the order in which they were last saved.
            foreach (var id in created.Reverse())
            {
                await PayeesApi.SetAsync(browser, id, account, "Rwe", ct);
            }

            await using var holding = await holder.Database.BeginTransactionAsync(ct);
            await holder.LockSidesAsync(created[1], ct);
            var merging = PayeesApi.MergeAsync(browser, payee, kept, ct);
            await holder.UntilWaitingAsync(ct, merging);
            var deleting = RecurringTransactionsApi.DeleteAsync(browser, rule, ct);
            await holder.UntilWaitingAsync(ct, merging, deleting);
            await holding.CommitAsync(ct);

            Assert.Equal([HttpStatusCode.NoContent, HttpStatusCode.NoContent], await StatusesAsync(merging, deleting));
            Assert.Equal([("Rewe", 5, 0)], await PayeesApi.ListWithMentionsAsync(browser, ct));
        }
    }

    [Theory]
    [InlineData("Rwe")]
    [InlineData("Rewe")]
    public async Task A_merge_is_outdated_if_either_payee_is_renamed_first(string renamed)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser, account, payee, kept) = await SetUpAsync(ct);
        using (browser)
        {
            await using var holder = await Database.OpenAsync(app, ct);
            await using var holding = await HoldPayeesAsync(holder, app, account, ct);
            var renaming = PayeesApi.RenameAsync(browser, renamed == "Rwe" ? payee : kept, "Aldi", ct);
            await holder.UntilWaitingAsync(ct, renaming);
            var merging = PayeesApi.MergeAsync(browser, payee, kept, ct);
            await holder.UntilWaitingAsync(ct, renaming, merging);
            await holding.CommitAsync(ct);

            Assert.Equal([HttpStatusCode.NoContent, HttpStatusCode.Conflict], await StatusesAsync(renaming, merging));
            Assert.Equal(
                [("Aldi", 1, 0), (renamed == "Rwe" ? "Rewe" : "Rwe", 1, 0)], await PayeesApi.ListWithMentionsAsync(browser, ct));
        }
    }

    [Fact]
    public async Task During_a_merge_the_kept_payee_can_be_renamed_and_the_other_one_is_not_found()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser, _, payee, kept) = await SetUpAsync(ct);
        using (browser)
        {
            await using var holder = await Database.OpenAsync(app, ct);
            await using var holding = await HoldPayeeAsync(holder, payee, ct);
            var merging = PayeesApi.MergeAsync(browser, payee, kept, ct);
            await holder.UntilWaitingAsync(ct, merging);
            var renaming = PayeesApi.RenameAsync(browser, payee, "Aldi", ct);
            await holder.UntilWaitingAsync(ct, merging, renaming);
            // The name becomes free with the merge.
            var renamingKept = PayeesApi.RenameAsync(browser, kept, "Rwe", ct);
            await holder.UntilWaitingAsync(ct, merging, renaming, renamingKept);
            await holding.CommitAsync(ct);

            Assert.Equal(
                [HttpStatusCode.NoContent, HttpStatusCode.NotFound, HttpStatusCode.NoContent],
                await StatusesAsync(merging, renaming, renamingKept));
            Assert.Equal([("Rwe", 2, 0)], await PayeesApi.ListWithMentionsAsync(browser, ct));
        }
    }

    /// <summary>
    /// Merges two of "Rwe", "Rewe" and "Edeka" and then two of them again. <paramref name="moved"/> says whether the first one
    /// has already moved everything when the second one starts, or both only have the locks on what they are going to move.
    /// </summary>
    [Theory]
    [InlineData("Rwe", "Rewe", "Rewe", "Rwe", false, HttpStatusCode.NotFound, "Edeka 1, Rewe 2")]
    [InlineData("Rwe", "Rewe", "Rewe", "Rwe", true, HttpStatusCode.NotFound, "Edeka 1, Rewe 2")]
    [InlineData("Rwe", "Rewe", "Rwe", "Rewe", false, HttpStatusCode.NotFound, "Edeka 1, Rewe 2")]
    [InlineData("Rwe", "Rewe", "Rwe", "Rewe", true, HttpStatusCode.NotFound, "Edeka 1, Rewe 2")]
    [InlineData("Rwe", "Rewe", "Rwe", "Edeka", false, HttpStatusCode.NotFound, "Edeka 1, Rewe 2")]
    [InlineData("Rwe", "Rewe", "Rwe", "Edeka", true, HttpStatusCode.NotFound, "Edeka 1, Rewe 2")]
    [InlineData("Rwe", "Rewe", "Edeka", "Rewe", false, HttpStatusCode.NoContent, "Rewe 3")]
    [InlineData("Rwe", "Rewe", "Edeka", "Rewe", true, HttpStatusCode.NoContent, "Rewe 3")]
    [InlineData("Rwe", "Rewe", "Rewe", "Edeka", false, HttpStatusCode.NoContent, "Edeka 3")]
    [InlineData("Rwe", "Rewe", "Rewe", "Edeka", true, HttpStatusCode.NoContent, "Edeka 3")]
    [InlineData("Rwe", "Rewe", "Edeka", "Rwe", false, HttpStatusCode.NotFound, "Edeka 1, Rewe 2")]
    [InlineData("Rwe", "Rewe", "Edeka", "Rwe", true, HttpStatusCode.NotFound, "Edeka 1, Rewe 2")]
    public async Task Two_merges_follow_each_other(
        string first, string firstKept, string second, string secondKept, bool moved, HttpStatusCode secondStatus, string payees)
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser, account, _, _) = await SetUpAsync(ct);
        using (browser)
        {
            await PayeesApi.RecordAsync(browser, account, "Edeka", ct);
            var ids = new Dictionary<string, Guid>();
            foreach (var name in (string[])["Rwe", "Rewe", "Edeka"])
            {
                ids[name] = await PayeesApi.FindIdAsync(browser, name, ct);
            }

            await using var holder = await Database.OpenAsync(app, ct);
            await using var holding = moved
                ? await HoldPayeeAsync(holder, ids[first], ct)
                : await HoldPayeesAsync(holder, app, account, ct);
            var merging = PayeesApi.MergeAsync(browser, ids[first], ids[firstKept], ct);
            await holder.UntilWaitingAsync(ct, merging);
            var mergingNext = PayeesApi.MergeAsync(browser, ids[second], ids[secondKept], ct);
            await holder.UntilWaitingAsync(ct, merging, mergingNext);
            await holding.CommitAsync(ct);

            Assert.Equal([HttpStatusCode.NoContent, secondStatus], await StatusesAsync(merging, mergingNext));
            var left = await PayeesApi.ListWithMentionsAsync(browser, ct);
            Assert.Equal(payees, string.Join(", ", left.Select(payee => $"{payee.Name} {payee.Transactions}")));
        }
    }

    [Fact]
    public async Task Merging_during_every_other_change_never_fails_and_creates_nothing_twice()
    {
        var ct = TestContext.Current.CancellationToken;
        var (app, browser) = await AccountsApi.SignInOnNewInstanceAsync(sharedApp, ct);
        using (browser)
        {
            var account = await TransactionsApi.CreateAccountAsync(browser, ct);
            await using var db = await Database.OpenAsync(app, ct);
            for (var round = 0; round < 20; round++)
            {
                string[] names = [$"A{round}", $"B{round}", $"C{round}"];
                foreach (var name in names)
                {
                    await PayeesApi.RecordAsync(browser, account, name, ct);
                }

                var (a, b, c) = (
                    await PayeesApi.FindIdAsync(browser, names[0], ct),
                    await PayeesApi.FindIdAsync(browser, names[1], ct),
                    await PayeesApi.FindIdAsync(browser, names[2], ct));
                var edited = await PayeesApi.RecordAsync(browser, account, names[0], ct);
                var deleted = await PayeesApi.RecordAsync(browser, account, names[1], ct);
                var due = await IdOfAsync(NameAsync(browser, account, names[0], true, ct), ct);
                var editedRule = await IdOfAsync(NameAsync(browser, account, names[1], true, ct), ct);
                var deletedRule = await IdOfAsync(NameAsync(browser, account, names[0], true, ct), ct);
                await db.RecurringTransactions.Where(r => r.Id == due)
                    .ExecuteUpdateAsync(update => update.SetProperty(r => r.NextDate, TransactionsApi.Today), ct);

                var working = RecurringTransactionsApi.CreateDueAsync(app, due, ct);
                var changing = Task.WhenAll(
                    EditAsync(browser, account, edited, names[1], false, ct),
                    DeleteAsync(browser, deleted, false, ct),
                    EditAsync(browser, account, editedRule, names[0], true, ct),
                    DeleteAsync(browser, deletedRule, true, ct),
                    PayeesApi.MergeAsync(browser, a, b, ct),
                    PayeesApi.MergeAsync(browser, b, a, ct),
                    PayeesApi.MergeAsync(browser, b, c, ct),
                    PayeesApi.RenameAsync(browser, c, $"D{round}", ct));
                var naming = Task.WhenAll(
                    NameAsync(browser, account, names[0], false, ct),
                    NameAsync(browser, account, names[1], false, ct),
                    NameAsync(browser, account, names[0], true, ct),
                    NameAsync(browser, account, names[1], true, ct));

                Assert.All(await naming, response => Assert.Equal(HttpStatusCode.Created, response.StatusCode));
                // Outdated or gone, depending on which one came first.
                Assert.All(await changing, response => Assert.True(
                    response.StatusCode is HttpStatusCode.NoContent or HttpStatusCode.Conflict or HttpStatusCode.NotFound,
                    $"{response}"));
                await working;
                Assert.Equal(1, await db.CreatedBy(due).CountAsync(ct));
                Assert.False(await db.Transactions.AnyAsync(t => t.PayeeId == null, ct));
                Assert.False(await db.RecurringTransactions.AnyAsync(r => r.PayeeId == null, ct));
                await AssertNoneUnusedAsync(app, ct);
            }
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
