using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Kontorfish.Api.Common.Workspaces;
using Kontorfish.Api.Features.Transactions.EditTransaction;
using Kontorfish.Api.Tests.Testing;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Tests.Features.Transactions;

/// <summary>
/// What the handler finds before it saves. Saving itself uses <c>ExecuteUpdate</c>, which only the integration tests can
/// run.
/// </summary>
public sealed class EditTransactionHandlerTests : IDisposable
{
    private static readonly Guid Alice = Guid.NewGuid();

    private readonly KontorfishDbContext _db = InMemoryDatabase.Create();

    public void Dispose() => _db.Dispose();

    [Fact]
    public async Task Rejects_an_Account_in_another_Workspace_or_currency_or_one_that_Alice_cant_reach()
    {
        var workspace = await AddWorkspaceAsync(Alice);
        var account = await AddAccountAsync(workspace, "EUR");
        var expense = await AddExpenseAsync(account);
        var inYen = await AddAccountAsync(workspace, "JPY");
        var inBusiness = await AddAccountAsync(await AddWorkspaceAsync(Alice), "EUR");
        var others = await AddAccountAsync(await AddWorkspaceAsync(Guid.NewGuid()), "EUR");

        foreach (var (target, code) in (ValueTuple<Guid, string>[])[
            (others.Id, "account.unknown"),
            (Guid.NewGuid(), "account.unknown"),
            (inYen.Id, "account.otherCurrency"),
            (inBusiness.Id, "account.otherWorkspace")])
        {
            var result = await HandleAsync(Alice, expense.Id, target);

            var invalid = Assert.IsType<InvalidInput>(result.Result);
            Assert.Equal([("#/accountId", code)], invalid.Errors.Select(error => (error.Pointer, error.Code)));
        }
    }

    [Fact]
    public async Task Finds_no_transaction_in_another_Users_Workspace_whatever_the_Account()
    {
        var others = await AddAccountAsync(await AddWorkspaceAsync(Guid.NewGuid()), "EUR");
        var expense = await AddExpenseAsync(others);
        var own = await AddAccountAsync(await AddWorkspaceAsync(Alice), "EUR");

        Assert.IsType<NotFound>((await HandleAsync(Alice, expense.Id, own.Id)).Result);
    }

    [Fact]
    public async Task Rejects_an_outdated_version_before_checking_the_input()
    {
        var account = await AddAccountAsync(await AddWorkspaceAsync(Alice), "EUR");
        var expense = await AddExpenseAsync(account);

        var result = await HandleAsync(Alice, expense.Id, Guid.NewGuid(), outdatedBy: 1);

        Assert.IsType<Conflict>(result.Result);
    }

    [Fact]
    public async Task Rejects_an_outdated_version_of_either_side_of_a_transfer()
    {
        var (side, other) = await AddTransferAsync();
        // Only the database sets it.
        _db.Entry(other).Property(t => t.Version).CurrentValue = 8;
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);

        foreach (var (edited, otherVersion) in (ValueTuple<Transaction, uint?>[])[(side, 7), (side, null), (other, 1)])
        {
            var result = await HandleAsync(Alice, edited.Id, Guid.NewGuid(), otherVersion: otherVersion);
            Assert.IsType<Conflict>(result.Result);
        }

        Assert.IsType<InvalidInput>((await HandleAsync(Alice, side.Id, Guid.NewGuid(), otherVersion: 8)).Result);
    }

    [Fact]
    public async Task Rejects_Accounts_that_a_transfer_cant_connect()
    {
        var (side, other) = await AddTransferAsync();
        var account = await _db.Accounts.SingleAsync(a => a.Id == side.AccountId, TestContext.Current.CancellationToken);
        var workspace = await _db.Workspaces.SingleAsync(w => w.Id == account.WorkspaceId, TestContext.Current.CancellationToken);
        var inYen = await AddAccountAsync(workspace, "JPY");
        var inBusiness = await AddAccountAsync(await AddWorkspaceAsync(Alice), "EUR");
        var others = await AddAccountAsync(await AddWorkspaceAsync(Guid.NewGuid()), "EUR");

        await AssertRejectedAsync(side, other.AccountId, other.AccountId, null, "#/otherAccountId otherAccount.same");
        await AssertRejectedAsync(side, side.AccountId, inYen.Id, null, "#/otherAccountId otherAccount.otherCurrency");
        await AssertRejectedAsync(side, side.AccountId, inBusiness.Id, null, "#/otherAccountId otherAccount.otherWorkspace");
        await AssertRejectedAsync(side, side.AccountId, others.Id, null, "#/otherAccountId otherAccount.unknown");
        await AssertRejectedAsync(
            side, inBusiness.Id, others.Id, null, "#/accountId account.otherWorkspace", "#/otherAccountId otherAccount.unknown");
        await AssertRejectedAsync(other, other.AccountId, side.AccountId, "Bank", "#/payeeName payee.withOtherAccount");

        async Task AssertRejectedAsync(
            Transaction edited, Guid accountId, Guid? otherAccountId, string? payee, params string[] errors)
        {
            var result = await HandleAsync(
                Alice, edited.Id, accountId, otherVersion: 0, otherAccountId: otherAccountId, payee: payee);
            Assert.Equal(
                errors, Assert.IsType<InvalidInput>(result.Result).Errors.Select(found => $"{found.Pointer} {found.Code}"));
        }
    }

    [Fact]
    public async Task Asks_before_deleting_the_other_side_together_with_the_warning_about_the_starting_balance()
    {
        var (side, other) = await AddTransferAsync();
        var account = await _db.Accounts.SingleAsync(a => a.Id == side.AccountId, TestContext.Current.CancellationToken);
        await AddExpenseAsync(account, TransactionType.Opening);
        var otherAccount = await _db.Accounts.SingleAsync(a => a.Id == other.AccountId, TestContext.Current.CancellationToken);
        otherAccount.Name = "Savings";
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);

        var result = await HandleAsync(
            Alice, side.Id, account.Id, new DateOnly(2026, 11, 30), otherVersion: 0, payee: "Bank");

        var errors = Assert.IsType<InvalidInput>(result.Result).Errors;
        Assert.Equal(["transfer.deletesOtherSide", "date.beforeStart"], errors.Select(error => error.Code));
        Assert.Equal("Savings", errors[0].Params["account"]);
        Assert.Equal(account.Name, errors[1].Params["account"]);
    }

    [Fact]
    public async Task Warns_about_each_Account_that_a_side_moves_to_with_the_date_of_that_side()
    {
        var (side, other) = await AddTransferAsync();
        var account = await _db.Accounts.SingleAsync(a => a.Id == side.AccountId, TestContext.Current.CancellationToken);
        var workspace = await _db.Workspaces.SingleAsync(w => w.Id == account.WorkspaceId, TestContext.Current.CancellationToken);
        other.Date = new DateOnly(2026, 12, 3);
        var visa = await AddStartedAsync("Visa", new DateOnly(2026, 12, 2));
        var cash = await AddStartedAsync("Cash", new DateOnly(2026, 12, 4));

        await AssertWarnedAsync(visa.Id, cash.Id, ("Visa", new DateOnly(2026, 12, 2)), ("Cash", new DateOnly(2026, 12, 4)));
        await AssertWarnedAsync(cash.Id, visa.Id, ("Cash", new DateOnly(2026, 12, 4)));

        async Task<Account> AddStartedAsync(string name, DateOnly start)
        {
            var added = await AddAccountAsync(workspace, "EUR");
            added.Name = name;
            await AddExpenseAsync(added, TransactionType.Opening, start);
            return added;
        }

        async Task AssertWarnedAsync(Guid accountId, Guid otherAccountId, params (string Account, DateOnly Start)[] warnings)
        {
            var result = await HandleAsync(Alice, side.Id, accountId, otherVersion: 0, otherAccountId: otherAccountId);
            Assert.Equal(
                warnings,
                Assert.IsType<InvalidInput>(result.Result).Errors.Select(
                    error => ((string)error.Params["account"], (DateOnly)error.Params["start"])));
        }
    }

    [Fact]
    public async Task Rejects_an_Account_to_transfer_to_that_is_the_same_unreachable_or_in_another_Workspace_or_currency()
    {
        var workspace = await AddWorkspaceAsync(Alice);
        var account = await AddAccountAsync(workspace, "EUR");
        var expense = await AddExpenseAsync(account);
        var target = await AddAccountAsync(workspace, "EUR");
        var inYen = await AddAccountAsync(workspace, "JPY");
        var inBusiness = await AddAccountAsync(await AddWorkspaceAsync(Alice), "EUR");
        var others = await AddAccountAsync(await AddWorkspaceAsync(Guid.NewGuid()), "EUR");

        foreach (var (accountId, picked, code) in (ValueTuple<Guid, Guid, string>[])[
            (account.Id, account.Id, "otherAccount.same"),
            // Moved there by the same edit.
            (target.Id, target.Id, "otherAccount.same"),
            (account.Id, others.Id, "otherAccount.unknown"),
            (account.Id, inBusiness.Id, "otherAccount.otherWorkspace"),
            (account.Id, inYen.Id, "otherAccount.otherCurrency")])
        {
            var result = await HandleAsync(Alice, expense.Id, accountId, otherAccountId: picked, payee: "Bank");

            Assert.Equal(
                [("#/otherAccountId", code), ("#/payeeName", "payee.withOtherAccount")],
                Assert.IsType<InvalidInput>(result.Result).Errors.Select(error => (error.Pointer, error.Code)));
        }
    }

    [Fact]
    public async Task Warns_about_each_Account_that_starts_later_when_an_expense_becomes_a_transfer()
    {
        var workspace = await AddWorkspaceAsync(Alice);
        var (account, picked) = (await AddAccountAsync(workspace, "EUR"), await AddAccountAsync(workspace, "EUR"));
        (account.Name, picked.Name) = ("Checking", "Savings");
        await AddExpenseAsync(account, TransactionType.Opening, new DateOnly(2026, 12, 5));
        await AddExpenseAsync(picked, TransactionType.Opening, new DateOnly(2026, 12, 6));
        var expense = await AddExpenseAsync(account);

        // It has been before the start of its own Account already.
        Assert.Equal(["Savings"], await WarnedAsync(new DateOnly(2026, 12, 1)));
        Assert.Equal(["Checking", "Savings"], await WarnedAsync(new DateOnly(2026, 12, 2)));

        async Task<IEnumerable<object>> WarnedAsync(DateOnly date)
        {
            var result = await HandleAsync(Alice, expense.Id, account.Id, date, otherAccountId: picked.Id);
            return Assert.IsType<InvalidInput>(result.Result).Errors.Select(warning => warning.Params["account"]);
        }
    }

    [Fact]
    public async Task Names_the_Account_in_the_warning_about_a_transfer()
    {
        var (side, other) = await AddTransferAsync();
        var account = await _db.Accounts.SingleAsync(a => a.Id == other.AccountId, TestContext.Current.CancellationToken);
        account.Name = "Savings";
        await AddExpenseAsync(account, TransactionType.Opening);

        var result = await HandleAsync(
            Alice, other.Id, account.Id, new DateOnly(2026, 11, 30), otherVersion: 0, otherAccountId: side.AccountId);

        var warning = Assert.Single(Assert.IsType<InvalidInput>(result.Result).Errors);
        Assert.Equal(("date.beforeStart", "Savings"), (warning.Code, warning.Params["account"]));
    }

    [Fact]
    public async Task Finds_no_opening_transaction_to_move()
    {
        var workspace = await AddWorkspaceAsync(Alice);
        var account = await AddAccountAsync(workspace, "EUR");
        var opening = await AddExpenseAsync(account, TransactionType.Opening);
        var target = await AddAccountAsync(workspace, "EUR");

        Assert.IsType<NotFound>((await HandleAsync(Alice, opening.Id, target.Id)).Result);
    }

    [Fact]
    public async Task Warns_about_a_new_date_before_the_starting_balance()
    {
        var account = await AddAccountAsync(await AddWorkspaceAsync(Alice), "EUR");
        await AddExpenseAsync(account, TransactionType.Opening);
        var expense = await AddExpenseAsync(account);

        var result = await HandleAsync(Alice, expense.Id, account.Id, new DateOnly(2026, 11, 30));

        var warning = Assert.Single(Assert.IsType<InvalidInput>(result.Result).Errors);
        Assert.Equal(("date.beforeStart", new DateOnly(2026, 12, 1)), (warning.Code, warning.Params["start"]));
    }

    [Fact]
    public async Task Warns_about_a_move_to_an_Account_that_starts_later()
    {
        var workspace = await AddWorkspaceAsync(Alice);
        var expense = await AddExpenseAsync(await AddAccountAsync(workspace, "EUR"));
        var target = await AddAccountAsync(workspace, "EUR");
        await AddExpenseAsync(target, TransactionType.Opening, new DateOnly(2026, 12, 2));

        var result = await HandleAsync(Alice, expense.Id, target.Id);

        var warning = Assert.Single(Assert.IsType<InvalidInput>(result.Result).Errors);
        Assert.Equal(("date.beforeStart", new DateOnly(2026, 12, 2)), (warning.Code, warning.Params["start"]));
    }

    [Fact]
    public async Task Reports_invalid_input_without_the_warning()
    {
        var account = await AddAccountAsync(await AddWorkspaceAsync(Alice), "EUR");
        await AddExpenseAsync(account, TransactionType.Opening);
        var expense = await AddExpenseAsync(account);

        var result = await HandleAsync(Alice, expense.Id, account.Id, new DateOnly(1899, 12, 31));

        Assert.Equal(["date.tooEarly"], Assert.IsType<InvalidInput>(result.Result).Errors.Select(error => error.Code));
    }

    private async Task<Results<NoContent, InvalidInput, NotFound, Conflict>> HandleAsync(
        Guid userId,
        Guid transactionId,
        Guid accountId,
        DateOnly? date = null,
        uint outdatedBy = 0,
        uint? otherVersion = null,
        Guid? otherAccountId = null,
        string? payee = null) =>
        await new EditTransactionHandler(_db, TimeProvider.System).HandleAsync(
            userId,
            transactionId,
            new EditTransactionRequest(
                accountId,
                (await _db.Transactions.SingleAsync(t => t.Id == transactionId, TestContext.Current.CancellationToken)).Version + outdatedBy,
                -350,
                date ?? new DateOnly(2026, 12, 1),
                "Coffee",
                "UTC",
                PayeeName: payee,
                OtherVersion: otherVersion,
                OtherAccountId: otherAccountId),
            TestContext.Current.CancellationToken);

    private async Task<(Transaction Side, Transaction Other)> AddTransferAsync()
    {
        var workspace = await AddWorkspaceAsync(Alice);
        var side = await AddExpenseAsync(await AddAccountAsync(workspace, "EUR"));
        _db.AddOtherSide(side, (await AddAccountAsync(workspace, "EUR")).Id);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return (side, await _db.Transactions.SingleAsync(t => t.Id == side.OtherSideId, TestContext.Current.CancellationToken));
    }

    private async Task<Workspace> AddWorkspaceAsync(Guid member)
    {
        var workspace = new Workspace();
        workspace.Members.Add(new WorkspaceMember { UserId = member });
        _db.Workspaces.Add(workspace);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return workspace;
    }

    private async Task<Account> AddAccountAsync(Workspace workspace, string currency)
    {
        var account = new Account { WorkspaceId = workspace.Id, Name = currency, Type = AccountType.Cash, Currency = currency };
        _db.Accounts.Add(account);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return account;
    }

    private async Task<Transaction> AddExpenseAsync(
        Account account, TransactionType type = TransactionType.Ordinary, DateOnly? date = null)
    {
        var transaction = new Transaction
        {
            Type = type,
            Date = date ?? new DateOnly(2026, 12, 1),
            Amount = -1250,
            Currency = account.Currency,
            Title = type == TransactionType.Ordinary ? "Groceries" : null,
            CreatedAt = DateTimeOffset.UnixEpoch,
            TimeZone = "Europe/Berlin",
        };
        account.Transactions.Add(transaction);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return transaction;
    }
}
