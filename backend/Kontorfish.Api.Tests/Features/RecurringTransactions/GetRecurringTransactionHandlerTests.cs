using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.Common.Workspaces;
using Kontorfish.Api.Features.RecurringTransactions.GetRecurringTransaction;
using Kontorfish.Api.Tests.Testing;

namespace Kontorfish.Api.Tests.Features.RecurringTransactions;

public sealed class GetRecurringTransactionHandlerTests : IDisposable
{
    private static readonly Guid Alice = Guid.NewGuid();

    private readonly KontorfishDbContext _db = InMemoryDatabase.Create();

    public void Dispose() => _db.Dispose();

    [Fact]
    public async Task Reads_everything_the_form_shows()
    {
        var rent = await AddAsync(Alice);

        Assert.Equal(
            new GetRecurringTransactionResponse(
                rent.Id,
                new GetRecurringTransactionAccount(rent.AccountId, "Checking", "EUR"),
                -120_000,
                "Rent",
                new NamedPayee(rent.PayeeId!.Value, "Landlord"),
                null,
                "Flat 3",
                3,
                IntervalUnit.Months,
                new DateOnly(2027, 2, 28),
                new DateOnly(2027, 12, 31),
                0),
            await HandleAsync(rent.Id));
    }

    [Fact]
    public async Task Names_the_other_Account_if_it_creates_transfers()
    {
        var plan = await AddAsync(Alice);
        var savings = new Account
        {
            WorkspaceId = plan.PayeeWorkspaceId!.Value,
            Name = "Savings",
            Type = AccountType.Savings,
            Currency = "EUR",
        };
        _db.Accounts.Add(savings);
        plan.ChangePayee(null);
        plan.ChangeOtherAccount(savings);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);

        var read = await HandleAsync(plan.Id);

        Assert.Equal((null, new OtherAccount(savings.Id, "Savings")), (read!.Payee, read.OtherAccount));
    }

    [Fact]
    public async Task Finds_none_in_another_Users_Workspace()
    {
        var others = await AddAsync(Guid.NewGuid());

        Assert.Null(await HandleAsync(others.Id));
        Assert.Null(await HandleAsync(Guid.NewGuid()));
    }

    private Task<GetRecurringTransactionResponse?> HandleAsync(Guid id) =>
        new GetRecurringTransactionHandler(_db).HandleAsync(Alice, id, TestContext.Current.CancellationToken);

    private async Task<RecurringTransaction> AddAsync(Guid member)
    {
        var workspace = new Workspace();
        workspace.Members.Add(new WorkspaceMember { UserId = member });
        _db.Workspaces.Add(workspace);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        var account = new Account { WorkspaceId = workspace.Id, Name = "Checking", Type = AccountType.Checking, Currency = "EUR" };
        _db.Accounts.Add(account);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        var recurring = new RecurringTransaction
        {
            AccountId = account.Id,
            Amount = -120_000,
            Currency = "EUR",
            Title = "Rent",
            Payee = new Payee { WorkspaceId = workspace.Id, Name = "Landlord" },
            Description = "Flat 3",
            IntervalCount = 3,
            IntervalUnit = IntervalUnit.Months,
            NextDate = new DateOnly(2027, 2, 28),
            OriginalDay = 31,
            EndDate = new DateOnly(2027, 12, 31),
            TimeZone = "UTC",
        };
        _db.RecurringTransactions.Add(recurring);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return recurring;
    }
}
