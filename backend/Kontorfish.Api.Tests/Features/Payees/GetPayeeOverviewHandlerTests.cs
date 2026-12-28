using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Features.Payees.GetPayeeOverview;
using Kontorfish.Api.Tests.Testing;
using Microsoft.Extensions.Time.Testing;

namespace Kontorfish.Api.Tests.Features.Payees;

public sealed class GetPayeeOverviewHandlerTests : IDisposable
{
    private static readonly Guid Alice = Guid.NewGuid();
    private static readonly DateOnly Today = new(2026, 12, 23);

    private readonly KontorfishDbContext _db = InMemoryDatabase.Create();

    public void Dispose() => _db.Dispose();

    [Fact]
    public async Task Adds_up_expenses_and_income_apart_and_for_each_currency_on_its_own()
    {
        var payee = await _db.AddPayeeAsync(Alice, "Rewe");
        await AddAccountAsync(payee, "USD", (Today, 70));
        await AddAccountAsync(payee, "EUR", (Today, -1_000), (Today.AddDays(-9), -200), (Today, 50));
        await AddAccountAsync(payee, "EUR", (Today.AddDays(-1), -34));

        Assert.Equal([new("EUR", 1_234, 50), new("USD", 0, 70)], (await ReadAsync(payee.Id))!.Totals);
    }

    [Fact]
    public async Task Leaves_out_upcoming_transactions_and_other_payees()
    {
        var payee = await _db.AddPayeeAsync(Alice, "Rewe");
        await AddAccountAsync(payee, "EUR", (Today.AddDays(1), -1_000));
        await AddAccountAsync(await _db.AddPayeeAsync(Alice, "Edeka"), "EUR", (Today, -1_000));

        var overview = await ReadAsync(payee.Id);

        Assert.Equal("Rewe", overview!.Name);
        Assert.Empty(overview.Totals);
    }

    [Fact]
    public async Task Reads_only_payees_in_a_Workspace_the_User_is_a_member_of() =>
        Assert.Null(await ReadAsync((await _db.AddPayeeAsync(Guid.NewGuid(), "Doctor")).Id));

    private Task<GetPayeeOverviewResponse?> ReadAsync(Guid payee) =>
        new GetPayeeOverviewHandler(_db, new FakeTimeProvider(new DateTimeOffset(2026, 12, 23, 23, 30, 0, TimeSpan.Zero)))
            .HandleAsync(Alice, payee, "UTC", TestContext.Current.CancellationToken);

    private async Task AddAccountAsync(Payee payee, string currency, params (DateOnly Date, long Amount)[] transactions)
    {
        var account = new Account { WorkspaceId = payee.WorkspaceId, Name = "Account", Type = AccountType.Checking, Currency = currency };
        foreach (var (date, amount) in transactions)
        {
            account.Transactions.Add(new Transaction
            {
                Type = TransactionType.Ordinary,
                Date = date,
                Amount = amount,
                Currency = currency,
                Title = "Shopping",
                Payee = payee,
                CreatedAt = DateTimeOffset.UnixEpoch,
                TimeZone = "UTC",
            });
        }

        _db.Accounts.Add(account);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
    }
}
