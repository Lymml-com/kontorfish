using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.Common.Workspaces;
using Kontorfish.Api.Features.Transactions.GetTransaction;
using Kontorfish.Api.Tests.Testing;

namespace Kontorfish.Api.Tests.Features.Transactions;

public sealed class GetTransactionHandlerTests : IDisposable
{
    private static readonly Guid Alice = Guid.NewGuid();

    private readonly KontorfishDbContext _db = InMemoryDatabase.Create();

    public void Dispose() => _db.Dispose();

    [Fact]
    public async Task Returns_an_expense_with_its_Account()
    {
        var account = await AddAccountAsync(Alice);
        var expense = await AddTransactionAsync(account, TransactionType.Ordinary, "Groceries", "Corner shop", "For the party");

        var response = await HandleAsync(Alice, expense.Id);

        Assert.Equal(
            new GetTransactionResponse(
                expense.Id,
                TransactionType.Ordinary,
                new GetTransactionAccount(account.Id, "Checking", "EUR"),
                -1250,
                new DateOnly(2026, 12, 1),
                "Groceries",
                new NamedPayee(expense.Payee!.Id, "Corner shop"),
                OtherAccount: null,
                OtherSide: null,
                "For the party",
                RecurringTransaction: null,
                expense.Version,
                OtherVersion: null),
            response);
    }

    [Fact]
    public async Task Names_the_recurring_transaction_that_created_it()
    {
        var account = await AddAccountAsync(Alice);
        var rent = await AddRecurringTransactionAsync(account, "Rent");
        await AddRecurringTransactionAsync(account, "Insurance");
        var created = await AddTransactionAsync(account, TransactionType.Ordinary, "Rent with repairs", createdBy: rent);

        var response = await HandleAsync(Alice, created.Id);

        Assert.Equal(new GetTransactionRecurringTransaction(rent.Id, "Rent"), response?.RecurringTransaction);
    }

    [Fact]
    public async Task Returns_a_side_of_a_transfer_with_the_other_side_and_its_Account()
    {
        var account = await AddAccountAsync(Alice);
        var savings = new Account { WorkspaceId = account.WorkspaceId, Name = "Savings", Type = AccountType.Savings, Currency = "EUR" };
        _db.Accounts.Add(savings);
        var side = await AddTransactionAsync(account, TransactionType.Ordinary, "Savings plan");
        _db.AddOtherSide(side, savings.Id);
        side.Date = new DateOnly(2026, 12, 3);
        side.Title = "To savings";
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);

        var response = await HandleAsync(Alice, side.Id);
        var opposite = await HandleAsync(Alice, side.OtherSideId!.Value);

        Assert.Equal((new OtherAccount(savings.Id, "Savings"), 0u), (response?.OtherAccount, response?.OtherVersion));
        Assert.Equal(new OtherAccount(account.Id, "Checking"), opposite?.OtherAccount);
        Assert.Equal(1250, opposite?.Amount);
        Assert.Equal(
            new GetTransactionOtherSide(side.OtherSideId.Value, new DateOnly(2026, 12, 1), "Savings plan"), response?.OtherSide);
        Assert.Equal(new GetTransactionOtherSide(side.Id, new DateOnly(2026, 12, 3), "To savings"), opposite?.OtherSide);
    }

    [Fact]
    public async Task Names_the_recurring_transaction_on_both_sides_of_a_transfer_it_created()
    {
        var account = await AddAccountAsync(Alice);
        var savings = new Account { WorkspaceId = account.WorkspaceId, Name = "Savings", Type = AccountType.Savings, Currency = "EUR" };
        _db.Accounts.Add(savings);
        var plan = await AddRecurringTransactionAsync(account, "Savings plan");
        var side = await AddTransactionAsync(account, TransactionType.Ordinary, "Holidays", createdBy: plan);
        _db.AddOtherSide(side, savings.Id);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);

        var created = await HandleAsync(Alice, side.Id);
        var other = await HandleAsync(Alice, side.OtherSideId!.Value);

        var expected = new GetTransactionRecurringTransaction(plan.Id, "Savings plan");
        Assert.Equal((expected, expected), (created?.RecurringTransaction, other?.RecurringTransaction));
    }

    [Fact]
    public async Task Returns_nothing_for_a_transaction_in_another_Users_Workspace()
    {
        var account = await AddAccountAsync(Guid.NewGuid());
        var expense = await AddTransactionAsync(account, TransactionType.Ordinary, "Groceries");
        var opening = await AddTransactionAsync(account, TransactionType.Opening, title: null);

        Assert.Null(await HandleAsync(Alice, expense.Id));
        Assert.Null(await HandleAsync(Alice, opening.Id));
    }

    [Fact]
    public async Task Returns_an_opening_transaction_without_a_title()
    {
        var account = await AddAccountAsync(Alice);
        var opening = await AddTransactionAsync(account, TransactionType.Opening, title: null);

        var response = await HandleAsync(Alice, opening.Id);

        Assert.Equal(
            new GetTransactionResponse(
                opening.Id,
                TransactionType.Opening,
                new GetTransactionAccount(account.Id, "Checking", "EUR"),
                -1250,
                new DateOnly(2026, 12, 1),
                Title: null,
                Payee: null,
                OtherAccount: null,
                OtherSide: null,
                Description: null,
                RecurringTransaction: null,
                opening.Version,
                OtherVersion: null),
            response);
    }

    [Fact]
    public async Task Returns_nothing_for_an_unknown_ID()
    {
        var account = await AddAccountAsync(Alice);
        await AddTransactionAsync(account, TransactionType.Ordinary, "Groceries");

        Assert.Null(await HandleAsync(Alice, Guid.NewGuid()));
    }

    private Task<GetTransactionResponse?> HandleAsync(Guid userId, Guid transactionId) =>
        new GetTransactionHandler(_db).HandleAsync(userId, transactionId, TestContext.Current.CancellationToken);

    private async Task<Account> AddAccountAsync(Guid member)
    {
        var workspace = new Workspace();
        workspace.Members.Add(new WorkspaceMember { UserId = member });
        _db.Workspaces.Add(workspace);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);

        var account = new Account { WorkspaceId = workspace.Id, Name = "Checking", Type = AccountType.Checking, Currency = "EUR" };
        _db.Accounts.Add(account);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return account;
    }

    private async Task<RecurringTransaction> AddRecurringTransactionAsync(Account account, string title)
    {
        var recurring = new RecurringTransaction
        {
            AccountId = account.Id,
            Amount = -120_000,
            Currency = account.Currency,
            Title = title,
            IntervalCount = 1,
            IntervalUnit = IntervalUnit.Months,
            NextDate = new DateOnly(2027, 1, 1),
            OriginalDay = 1,
            TimeZone = "Europe/Berlin",
        };
        _db.RecurringTransactions.Add(recurring);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return recurring;
    }

    private async Task<Transaction> AddTransactionAsync(
        Account account,
        TransactionType type,
        string? title,
        string? payee = null,
        string? description = null,
        RecurringTransaction? createdBy = null)
    {
        var transaction = new Transaction
        {
            RecurringTransactionId = createdBy?.Id,
            Type = type,
            Date = new DateOnly(2026, 12, 1),
            Amount = -1250,
            Currency = account.Currency,
            Title = title,
            Payee = payee is null ? null : new Payee { WorkspaceId = account.WorkspaceId, Name = payee },
            Description = description,
            CreatedAt = DateTimeOffset.UnixEpoch,
            TimeZone = "Europe/Berlin",
        };
        account.Transactions.Add(transaction);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return transaction;
    }
}
