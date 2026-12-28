using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.Common.Workspaces;
using Kontorfish.Api.Features.Payees.ListPayeesWithMentions;
using Kontorfish.Api.Tests.Testing;

namespace Kontorfish.Api.Tests.Features.Payees;

public sealed class ListPayeesWithMentionsHandlerTests : IDisposable
{
    private static readonly Guid Alice = Guid.NewGuid();

    private readonly KontorfishDbContext _db = InMemoryDatabase.Create();

    public void Dispose() => _db.Dispose();

    [Fact]
    public async Task Counts_the_transactions_and_recurring_transactions_that_name_each_payee()
    {
        var account = AddAccount(Alice);
        var rewe = AddPayee(account, "Rewe");
        var landlord = AddPayee(account, "Landlord");
        var gym = AddPayee(account, "Gym");
        AddTransaction(account, rewe);
        AddTransaction(account, rewe);
        AddTransaction(account, landlord);
        AddTransaction(account, payee: null);
        AddRecurringTransaction(account, landlord);
        AddRecurringTransaction(account, gym);
        AddRecurringTransaction(account, gym);

        Assert.Equivalent(
            new[]
            {
                new PayeeWithMentions(rewe.Id, "Rewe", 2, 0, rewe.Version),
                new PayeeWithMentions(landlord.Id, "Landlord", 1, 1, landlord.Version),
                new PayeeWithMentions(gym.Id, "Gym", 0, 2, gym.Version),
            },
            (await HandleAsync(null))?.Payees,
            strict: true);
    }

    [Fact]
    public async Task Lists_only_the_payees_of_a_Workspace_the_User_is_a_member_of()
    {
        var own = AddAccount(Alice);
        var others = AddAccount(Guid.NewGuid());
        AddTransaction(own, AddPayee(own, "Rewe"));
        AddTransaction(others, AddPayee(others, "Doctor"));

        Assert.Equal(["Rewe"], (await HandleAsync(own.WorkspaceId))?.Payees.Select(payee => payee.Name));
        Assert.Null(await HandleAsync(others.WorkspaceId));
    }

    private async Task<ListPayeesWithMentionsResponse?> HandleAsync(Guid? workspaceId)
    {
        var ct = TestContext.Current.CancellationToken;
        await _db.SaveChangesAsync(ct);
        return await new ListPayeesWithMentionsHandler(_db).HandleAsync(Alice, workspaceId, ct);
    }

    private Account AddAccount(Guid member)
    {
        var workspace = new Workspace();
        workspace.Members.Add(new WorkspaceMember { UserId = member });
        _db.Workspaces.Add(workspace);
        return _db.Accounts.Add(
            new Account { WorkspaceId = workspace.Id, Name = "Checking", Type = AccountType.Checking, Currency = "EUR" }).Entity;
    }

    private Payee AddPayee(Account account, string name) =>
        _db.Payees.Add(new Payee { WorkspaceId = account.WorkspaceId, Name = name }).Entity;

    private void AddTransaction(Account account, Payee? payee) => _db.Transactions.Add(new Transaction
    {
        AccountId = account.Id,
        Type = TransactionType.Ordinary,
        Date = new DateOnly(2026, 12, 1),
        Amount = -100,
        Currency = "EUR",
        Title = "Shopping",
        Payee = payee,
        CreatedAt = new DateTimeOffset(2026, 12, 1, 12, 0, 0, TimeSpan.Zero),
        TimeZone = "UTC",
    });

    private void AddRecurringTransaction(Account account, Payee payee) => _db.RecurringTransactions.Add(new RecurringTransaction
    {
        AccountId = account.Id,
        Amount = -100,
        Currency = "EUR",
        Title = "Membership",
        Payee = payee,
        IntervalCount = 1,
        IntervalUnit = IntervalUnit.Months,
        NextDate = new DateOnly(2027, 1, 1),
        OriginalDay = 1,
        TimeZone = "UTC",
    });
}
