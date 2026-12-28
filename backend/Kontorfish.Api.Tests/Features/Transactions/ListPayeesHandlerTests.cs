using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.Common.Workspaces;
using Kontorfish.Api.Features.Transactions.ListPayees;
using Kontorfish.Api.Tests.Testing;

namespace Kontorfish.Api.Tests.Features.Transactions;

public sealed class ListPayeesHandlerTests : IDisposable
{
    private static readonly Guid Alice = Guid.NewGuid();

    private readonly KontorfishDbContext _db = InMemoryDatabase.Create();

    public void Dispose() => _db.Dispose();

    [Fact]
    public async Task Lists_the_payee_whose_latest_transaction_was_entered_last_first()
    {
        var account = await AddAccountAsync(Alice);
        var rewe = AddPayee(account, "Rewe");
        var bakery = AddPayee(account, "Bakery");
        var landlord = AddPayee(account, "Landlord");
        await AddTransactionAsync(account, rewe, enteredOn: 1, date: 24);
        await AddTransactionAsync(account, bakery, enteredOn: 2, date: 23);
        await AddTransactionAsync(account, landlord, enteredOn: 3, date: 1);
        await AddTransactionAsync(account, rewe, enteredOn: 4, date: 2);
        await AddTransactionAsync(account, payee: null, enteredOn: 5, date: 5);

        Assert.Equal(
            [new NamedPayee(rewe.Id, "Rewe"), new NamedPayee(landlord.Id, "Landlord"), new NamedPayee(bakery.Id, "Bakery")],
            (await HandleAsync(null))?.Payees);
    }

    [Fact]
    public async Task Lists_the_payees_that_only_recurring_transactions_name_last()
    {
        var account = await AddAccountAsync(Alice);
        var gym = AddPayee(account, "Gym");
        _db.RecurringTransactions.Add(new RecurringTransaction
        {
            AccountId = account.Id,
            Amount = -100,
            Currency = "EUR",
            Title = "Membership",
            Payee = gym,
            IntervalCount = 1,
            IntervalUnit = IntervalUnit.Months,
            NextDate = new DateOnly(2027, 1, 1),
            OriginalDay = 1,
            TimeZone = "UTC",
        });
        await AddTransactionAsync(account, AddPayee(account, "Rewe"), enteredOn: 1, date: 1);
        await AddTransactionAsync(account, AddPayee(account, "Bakery"), enteredOn: 2, date: 1);

        Assert.Equal(["Bakery", "Rewe", "Gym"], (await HandleAsync(null))?.Payees.Select(payee => payee.Name));
    }

    [Fact]
    public async Task Lists_only_the_payees_of_a_Workspace_the_User_is_a_member_of()
    {
        var own = await AddAccountAsync(Alice);
        var others = await AddAccountAsync(Guid.NewGuid());
        await AddTransactionAsync(own, AddPayee(own, "Rewe"), enteredOn: 1, date: 1);
        await AddTransactionAsync(others, AddPayee(others, "Doctor"), enteredOn: 1, date: 1);

        Assert.Equal(["Rewe"], (await HandleAsync(own.WorkspaceId))?.Payees.Select(payee => payee.Name));
        Assert.Null(await HandleAsync(others.WorkspaceId));
    }

    private Task<ListPayeesResponse?> HandleAsync(Guid? workspaceId) =>
        new ListPayeesHandler(_db).HandleAsync(Alice, workspaceId, TestContext.Current.CancellationToken);

    private async Task<Account> AddAccountAsync(Guid member)
    {
        var workspace = new Workspace();
        workspace.Members.Add(new WorkspaceMember { UserId = member });
        _db.Workspaces.Add(workspace);
        var account = new Account { WorkspaceId = workspace.Id, Name = "Checking", Type = AccountType.Checking, Currency = "EUR" };
        _db.Accounts.Add(account);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return account;
    }

    private Payee AddPayee(Account account, string name) =>
        _db.Payees.Add(new Payee { WorkspaceId = account.WorkspaceId, Name = name }).Entity;

    /// <param name="account">The Account it is in.</param>
    /// <param name="payee">The payee it names, if any.</param>
    /// <param name="enteredOn">The day of December on which it was entered.</param>
    /// <param name="date">The day of December it counts for.</param>
    private async Task AddTransactionAsync(Account account, Payee? payee, int enteredOn, int date)
    {
        _db.Transactions.Add(new Transaction
        {
            AccountId = account.Id,
            Type = TransactionType.Ordinary,
            Date = new DateOnly(2026, 12, date),
            Amount = -100,
            Currency = "EUR",
            Title = "Shopping",
            Payee = payee,
            CreatedAt = new DateTimeOffset(2026, 12, enteredOn, 12, 0, 0, TimeSpan.Zero),
            TimeZone = "UTC",
        });
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
    }
}
