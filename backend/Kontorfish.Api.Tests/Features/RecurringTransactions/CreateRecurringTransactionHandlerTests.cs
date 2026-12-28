using System.Globalization;
using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.Common.Workspaces;
using Kontorfish.Api.Features.RecurringTransactions.CreateRecurringTransaction;
using Kontorfish.Api.Tests.Testing;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Kontorfish.Api.Tests.Features.RecurringTransactions;

public sealed class CreateRecurringTransactionHandlerTests : IDisposable
{
    private static readonly Guid Alice = Guid.NewGuid();

    private static readonly DateTimeOffset Now = new(2027, 1, 1, 10, 30, 0, TimeSpan.Zero);

    private static readonly CreateRecurringTransactionRequest Rent =
        new(-120_000, "Rent", 1, IntervalUnit.Months, new DateOnly(2027, 1, 31), "UTC");

    private readonly KontorfishDbContext _db = InMemoryDatabase.Create();

    public void Dispose() => _db.Dispose();

    [Fact]
    public async Task Saves_the_rule_with_the_day_and_time_zone_and_creates_no_transaction()
    {
        var account = await AddAccountAsync(Alice);

        var result = await HandleAsync(
            account.Id,
            Rent with { Title = " Rent ", PayeeName = " ", EndDate = new DateOnly(2027, 1, 31), TimeZone = "Europe/Berlin" });

        var id = Assert.IsType<Created<CreateRecurringTransactionResponse>>(result.Result).Value!.Id;
        var saved = Assert.Single(_db.RecurringTransactions);
        Assert.Equal((id, account.Id, "EUR", "Rent", null), (saved.Id, saved.AccountId, saved.Currency, saved.Title, saved.Payee));
        Assert.Equal((new DateOnly(2027, 1, 31), 31, "Europe/Berlin"), (saved.NextDate, saved.OriginalDay, saved.TimeZone));
        Assert.False(saved.IsEnded);
        Assert.Empty(_db.Transactions);
    }

    [Theory]
    [InlineData("Pacific/Pago_Pago", "2026-12-31", "2027-01-31")]
    [InlineData("Europe/Berlin", "2027-01-01", "2027-02-01")]
    [InlineData("Pacific/Kiritimati", "2027-01-02", "2027-02-02")]
    public async Task Creates_the_first_transaction_if_the_first_date_is_today_in_the_time_zone(
        string timeZone, string today, string next)
    {
        var account = await AddAccountAsync(Alice);

        var result = await HandleAsync(
            account.Id, Rent with { FirstDate = DateOnly.Parse(today, CultureInfo.InvariantCulture), TimeZone = timeZone });

        var id = Assert.IsType<Created<CreateRecurringTransactionResponse>>(result.Result).Value!.Id;
        var created = Assert.Single(_db.Transactions);
        Assert.Equal((id, account.Id, "Rent"), (created.RecurringTransactionId, created.AccountId, created.Title));
        Assert.Equal((DateOnly.Parse(today, CultureInfo.InvariantCulture), Now), (created.Date, created.CreatedAt));
        Assert.Equal(DateOnly.Parse(next, CultureInfo.InvariantCulture), Assert.Single(_db.RecurringTransactions).NextDate);
    }

    [Theory]
    [InlineData("Pacific/Pago_Pago", "2026-12-31", "2036-12-31")]
    [InlineData("Europe/Berlin", "2027-01-01", "2037-01-01")]
    [InlineData("Pacific/Kiritimati", "2027-01-02", "2037-01-02")]
    public async Task The_first_date_is_from_today_to_10_years_after_today_in_the_time_zone(
        string timeZone, string earliest, string latest)
    {
        var account = await AddAccountAsync(Alice);
        var (min, max) = (DateOnly.Parse(earliest, CultureInfo.InvariantCulture), DateOnly.Parse(latest, CultureInfo.InvariantCulture));
        Task<IEnumerable<string>> CheckAsync(DateOnly first) =>
            ErrorsOfAsync(account.Id, Rent with { FirstDate = first, TimeZone = timeZone });

        Assert.Empty(await CheckAsync(min));
        Assert.Empty(await CheckAsync(max));
        Assert.Equal(["firstDate.beforeToday"], await CheckAsync(min.AddDays(-1)));
        Assert.Equal(["firstDate.tooLate"], await CheckAsync(max.AddDays(1)));
    }

    [Fact]
    public async Task Everything_that_is_wrong_is_reported_in_the_order_of_the_form()
    {
        var account = await AddAccountAsync(Alice);

        Assert.Equal(
            [
                "amount.missing", "title.missing", "payee.tooLong", "description.tooLong", "intervalCount.missing",
                "intervalUnit.missing", "firstDate.missing", "timeZone.unknown",
            ],
            await ErrorsOfAsync(
                account.Id,
                new(null, " ", null, null, null, "Mars/Olympus_Mons", null, null, new string('p', 101), new string('d', 5_001))));
        Assert.Equal(
            ["amount.zero", "intervalCount.outOfRange", "firstDate.beforeToday", "endDate.beforeFirstDate"],
            await ErrorsOfAsync(
                account.Id,
                Rent with
                {
                    Amount = 0,
                    IntervalCount = 101,
                    FirstDate = new DateOnly(2026, 12, 31),
                    EndDate = new DateOnly(2026, 12, 30),
                }));
        Assert.Empty(_db.RecurringTransactions);
    }

    [Theory]
    [InlineData(0L, false)]
    [InlineData(1L, true)]
    [InlineData(100L, true)]
    [InlineData(long.MaxValue, false)]
    public async Task It_repeats_every_1_to_100_units(long count, bool accepted)
    {
        var account = await AddAccountAsync(Alice);

        var errors = await ErrorsOfAsync(account.Id, Rent with { IntervalCount = count });

        Assert.Equal(accepted ? [] : ["intervalCount.outOfRange"], errors);
    }

    [Fact]
    public async Task Answers_not_found_for_an_Account_in_another_Users_Workspace_whatever_the_input()
    {
        var account = await AddAccountAsync(Guid.NewGuid());

        Assert.IsType<NotFound>((await HandleAsync(account.Id, Rent)).Result);
        Assert.IsType<NotFound>((await HandleAsync(account.Id, Rent with { Title = null })).Result);
        Assert.Empty(_db.RecurringTransactions);
    }

    [Fact]
    public async Task Another_Account_has_to_be_a_different_one_in_the_same_Workspace_with_the_same_currency()
    {
        var checking = await AddAccountAsync(Alice);
        var savings = await AddAccountAsync(checking.WorkspaceId, "EUR");
        var dollars = await AddAccountAsync(checking.WorkspaceId, "USD");
        var inAnotherWorkspace = await AddAccountAsync(Alice);
        var bobs = await AddAccountAsync(Guid.NewGuid());
        Task<IEnumerable<string>> CheckAsync(Guid other, string? payee = null) =>
            ErrorsOfAsync(checking.Id, Rent with { OtherAccountId = other, PayeeName = payee });

        Assert.Equal(["otherAccount.same"], await CheckAsync(checking.Id));
        Assert.Equal(["otherAccount.otherCurrency"], await CheckAsync(dollars.Id));
        Assert.Equal(["otherAccount.otherWorkspace"], await CheckAsync(inAnotherWorkspace.Id));
        Assert.Equal(["otherAccount.unknown"], await CheckAsync(bobs.Id));
        Assert.Equal(["payee.withOtherAccount"], await CheckAsync(savings.Id, "Bank"));
        Assert.Empty(_db.RecurringTransactions);

        Assert.Empty(await CheckAsync(savings.Id, " "));
        var saved = Assert.Single(_db.RecurringTransactions);
        Assert.Equal((savings.Id, checking.WorkspaceId), (saved.OtherAccountId, saved.OtherAccountWorkspaceId));
    }

    private Task<Results<Created<CreateRecurringTransactionResponse>, InvalidInput, NotFound>> HandleAsync(
        Guid accountId, CreateRecurringTransactionRequest request) =>
        new CreateRecurringTransactionHandler(_db, new FixedTime(Now))
            .HandleAsync(Alice, accountId, request, TestContext.Current.CancellationToken);

    private async Task<IEnumerable<string>> ErrorsOfAsync(Guid accountId, CreateRecurringTransactionRequest request) =>
        (await HandleAsync(accountId, request)).Result is InvalidInput invalid ? invalid.Errors.Select(error => error.Code) : [];

    private async Task<Account> AddAccountAsync(Guid member)
    {
        var workspace = new Workspace();
        workspace.Members.Add(new WorkspaceMember { UserId = member });
        _db.Workspaces.Add(workspace);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return await AddAccountAsync(workspace.Id, "EUR");
    }

    private async Task<Account> AddAccountAsync(Guid workspaceId, string currency)
    {
        var account = new Account { WorkspaceId = workspaceId, Name = "Checking", Type = AccountType.Checking, Currency = currency };
        _db.Accounts.Add(account);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return account;
    }

    private sealed class FixedTime(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }
}
