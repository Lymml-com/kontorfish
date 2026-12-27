using System.Globalization;
using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.Common.Workspaces;
using Kontorfish.Api.Features.RecurringTransactions.ListRecurringTransactions;
using Kontorfish.Api.Tests.Testing;

namespace Kontorfish.Api.Tests.Features.RecurringTransactions;

public sealed class ListRecurringTransactionsHandlerTests : IDisposable
{
    private static readonly Guid Alice = Guid.NewGuid();

    private readonly KontorfishDbContext _db = InMemoryDatabase.Create();

    public void Dispose() => _db.Dispose();

    [Fact]
    public async Task Lists_the_active_ones_by_next_date_and_then_the_ended_ones()
    {
        var account = await AddAccountAsync(await AddWorkspaceAsync(Alice));
        await AddAsync(account, "Ended first", "2027-02-01", "2027-01-15");
        await AddAsync(account, "Later", "2027-03-01");
        await AddAsync(account, "Ended last", "2027-02-01", "2027-01-31");
        await AddAsync(account, "On its last date", "2027-02-01", "2027-02-01");
        await AddAsync(account, "gym", "2027-01-05");
        await AddAsync(account, "Fees", "2027-01-05");

        var response = await HandleAsync(null);

        Assert.NotNull(response);
        Assert.Equal(
            [
                ("Fees", false), ("gym", false), ("On its last date", false), ("Later", false),
                ("Ended last", true), ("Ended first", true),
            ],
            response.RecurringTransactions.Select(recurring => (recurring.Title, recurring.IsEnded)));
    }

    [Fact]
    public async Task Lists_only_those_of_the_Workspace_and_none_of_another_Users()
    {
        var home = await AddWorkspaceAsync(Alice);
        var club = await AddWorkspaceAsync(Alice);
        var bobs = await AddWorkspaceAsync(Guid.NewGuid());
        await AddAsync(await AddAccountAsync(home), "Rent", "2027-01-05");
        await AddAsync(await AddAccountAsync(club), "Hall", "2027-01-05");
        await AddAsync(await AddAccountAsync(bobs), "Bob's", "2027-01-05");

        Assert.Equal(["Rent"], (await HandleAsync(home))!.RecurringTransactions.Select(recurring => recurring.Title));
        Assert.Null(await HandleAsync(bobs));
        // It has to be named, because Alice has two.
        Assert.Null(await HandleAsync(null));
    }

    private Task<ListRecurringTransactionsResponse?> HandleAsync(Guid? workspaceId) =>
        new ListRecurringTransactionsHandler(_db).HandleAsync(Alice, workspaceId, TestContext.Current.CancellationToken);

    private async Task<Guid> AddWorkspaceAsync(Guid member)
    {
        var workspace = new Workspace();
        workspace.Members.Add(new WorkspaceMember { UserId = member });
        _db.Workspaces.Add(workspace);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return workspace.Id;
    }

    private async Task<Account> AddAccountAsync(Guid workspaceId)
    {
        var account = new Account { WorkspaceId = workspaceId, Name = "Checking", Type = AccountType.Checking, Currency = "EUR" };
        _db.Accounts.Add(account);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return account;
    }

    private async Task AddAsync(Account account, string title, string nextDate, string? endDate = null)
    {
        var next = DateOnly.Parse(nextDate, CultureInfo.InvariantCulture);
        _db.RecurringTransactions.Add(new RecurringTransaction
        {
            AccountId = account.Id,
            Amount = -100,
            Currency = account.Currency,
            Title = title,
            IntervalCount = 1,
            IntervalUnit = IntervalUnit.Months,
            NextDate = next,
            OriginalDay = next.Day,
            EndDate = endDate is null ? null : DateOnly.Parse(endDate, CultureInfo.InvariantCulture),
            TimeZone = "UTC",
        });
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
    }
}
