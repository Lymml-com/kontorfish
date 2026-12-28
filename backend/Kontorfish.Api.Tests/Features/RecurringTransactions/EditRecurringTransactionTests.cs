using System.Globalization;
using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.Common.Workspaces;
using Kontorfish.Api.Features.RecurringTransactions.EditRecurringTransaction;
using Kontorfish.Api.Tests.Testing;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Tests.Features.RecurringTransactions;

/// <summary>
/// What an edit changes, and who can edit. Locking, saving and finding payees need PostgreSQL, so only the integration tests
/// cover them.
/// </summary>
public sealed class EditRecurringTransactionTests : IDisposable
{
    private static readonly Guid Alice = Guid.NewGuid();

    /// <summary>15 January 2027 in UTC.</summary>
    private static readonly DateTimeOffset Now = new(2027, 1, 15, 10, 30, 0, TimeSpan.Zero);

    /// <summary>What the Accounts of a recurring transaction have in common.</summary>
    private static readonly AccountScope Euros = new(Guid.NewGuid(), "EUR");

    private readonly KontorfishDbContext _db = InMemoryDatabase.Create();

    public void Dispose() => _db.Dispose();

    [Fact]
    public async Task Changes_everything_but_the_time_zone_and_creates_nothing_that_is_not_due()
    {
        var rent = await AddAsync("2027-01-31");
        var savings = Guid.NewGuid();

        await EditAsync(rent, new(savings, 0, 5_000, " Salary ", 2, IntervalUnit.Weeks, Day("2027-01-22"), Day("2027-06-30"), null, " ", "Net"));

        Assert.Equal((savings, 5_000, "Salary", null, "Net"), (rent.AccountId, rent.Amount, rent.Title, rent.Payee, rent.Description));
        Assert.Equal((2, IntervalUnit.Weeks), (rent.IntervalCount, rent.IntervalUnit));
        Assert.Equal((Day("2027-01-22"), 22, Day("2027-06-30")), (rent.NextDate, rent.OriginalDay, rent.EndDate));
        Assert.Equal("Europe/Berlin", rent.TimeZone);
        Assert.Equal("", await CreatedAsync());
    }

    [Fact]
    public async Task A_next_date_that_stays_keeps_the_day_that_later_dates_return_to()
    {
        var rent = await AddAsync("2027-02-28", originalDay: 31);

        await EditAsync(rent, Unchanged(rent) with { Title = "Flat" });

        Assert.Equal((Day("2027-02-28"), 31), (rent.NextDate, rent.OriginalDay));
    }

    [Fact]
    public async Task A_new_next_date_sets_the_day_that_later_dates_follow()
    {
        var rent = await AddAsync("2027-02-28", originalDay: 31);

        await EditAsync(rent, Unchanged(rent) with { NextDate = Day("2027-04-30") });

        Assert.Equal((Day("2027-04-30"), 30), (rent.NextDate, rent.OriginalDay));
    }

    [Theory]
    [InlineData("Pacific/Pago_Pago", "2027-01-14")]
    [InlineData("Europe/Berlin", "2027-01-15")]
    [InlineData("Pacific/Kiritimati", "2027-01-16")]
    public async Task A_new_next_date_is_from_today_to_10_years_after_today_in_the_time_zone_of_the_rule(
        string timeZone, string today)
    {
        async Task<string[]> CheckAsync(DateOnly next)
        {
            var rent = await AddAsync("2027-01-31", timeZone: timeZone);
            return await ErrorsAsync(rent, Unchanged(rent) with { NextDate = next });
        }

        var (min, max) = (Day(today), Day(today).AddYears(10));
        Assert.Empty(await CheckAsync(min));
        Assert.Empty(await CheckAsync(max));
        Assert.Equal([$"nextDate.beforeToday {today}"], await CheckAsync(min.AddDays(-1)));
        Assert.Equal([$"nextDate.tooLate {max:yyyy-MM-dd}"], await CheckAsync(max.AddDays(1)));
    }

    [Fact]
    public async Task A_next_date_of_today_creates_the_transaction_with_the_new_values()
    {
        var rent = await AddAsync("2027-01-31");

        await EditAsync(rent, Unchanged(rent) with { Amount = -130_000, NextDate = Day("2027-01-15") });

        Assert.Equal("2027-01-15 -130000", await CreatedAsync());
        Assert.Equal((Day("2027-02-15"), 15), (rent.NextDate, rent.OriginalDay));
    }

    [Fact]
    public async Task A_day_that_has_been_handled_cannot_be_the_next_date_again()
    {
        var rent = await AddAsync("2027-01-15");
        await _db.CreateDueAsync(rent, Now, TestContext.Current.CancellationToken);

        Assert.Equal(["nextDate.alreadyHandled 2027-01-15"], await ErrorsAsync(rent, Unchanged(rent) with { NextDate = Day("2027-01-15") }));
        Assert.Empty(await ErrorsAsync(rent, Unchanged(rent) with { NextDate = Day("2027-01-16") }));
    }

    [Fact]
    public async Task What_was_due_before_the_edit_is_created_as_it_was_then()
    {
        // The worker is late: it hasn't handled these days yet.
        var rent = await AddAsync("2027-01-08", unit: IntervalUnit.Weeks);

        await EditAsync(rent, Unchanged(rent) with
        {
            Amount = -130_000,
            NextDate = Day("2027-01-20"),
            EndDate = Day("2027-01-01"),
            ApplyTo = ApplyTo.Future,
        });

        Assert.Equal("2027-01-08 -120000, 2027-01-15 -120000", await CreatedAsync());
        Assert.Equal(Day("2027-01-20"), rent.NextDate);
        Assert.True(rent.IsEnded);
    }

    [Theory]
    [InlineData(IntervalUnit.Months, "2027-02-15")]
    [InlineData(IntervalUnit.Weeks, "2027-01-22")]
    public async Task A_next_date_that_stays_but_is_due_is_created_first_and_goes_on_with_the_new_interval(IntervalUnit unit, string next)
    {
        var rent = await AddAsync("2027-01-15");

        await EditAsync(rent, Unchanged(rent) with { Amount = -130_000, IntervalUnit = unit, ApplyTo = ApplyTo.Future });

        Assert.Equal("2027-01-15 -120000", await CreatedAsync());
        Assert.Equal((-130_000, Day(next)), (rent.Amount, rent.NextDate));
    }

    [Fact]
    public async Task A_next_date_that_stays_but_is_due_also_keeps_the_day_that_later_dates_return_to()
    {
        // Creating what is due weekly moves that day, too.
        var rent = await AddAsync("2026-11-30", originalDay: 31, unit: IntervalUnit.Weeks);

        await EditAsync(rent, Unchanged(rent) with { IntervalUnit = IntervalUnit.Months });

        Assert.Equal((Day("2027-01-31"), 31), (rent.NextDate, rent.OriginalDay));
    }

    [Fact]
    public async Task An_end_date_before_the_next_date_ends_it_and_an_ended_one_can_be_edited()
    {
        var rent = await AddAsync("2027-01-31");

        await EditAsync(rent, Unchanged(rent) with { EndDate = Day("2027-01-30") });
        Assert.True(rent.IsEnded);

        var old = await AddAsync("2026-12-31", end: "2026-12-30");
        await EditAsync(old, Unchanged(old) with { Title = "Old flat", EndDate = Day("2026-12-29") });
        Assert.Equal(("Old flat", Day("2026-12-31")), (old.Title, old.NextDate));
        Assert.Equal("", await CreatedAsync());
    }

    [Fact]
    public async Task Continuing_an_ended_one_needs_a_next_date_from_today_on_and_leaves_the_gap()
    {
        var rent = await AddAsync("2026-10-31", end: "2026-10-30");

        Assert.Equal(["nextDate.beforeToday 2027-01-15"], await ErrorsAsync(rent, Unchanged(rent) with { EndDate = null }));
        rent.EndDate = Day("2026-10-30");
        await EditAsync(rent, Unchanged(rent) with { EndDate = null, NextDate = Day("2027-01-15") });

        Assert.Equal("2027-01-15 -120000", await CreatedAsync());
        Assert.False(rent.IsEnded);
    }

    [Fact]
    public async Task A_next_date_later_than_10_years_after_today_can_stay_but_not_be_set()
    {
        var rent = await AddAsync("2127-01-15");

        Assert.Empty(await ErrorsAsync(rent, Unchanged(rent)));
        var later = Day("2127-01-16");
        Assert.Equal(["nextDate.tooLate 2037-01-15"], await ErrorsAsync(rent, Unchanged(rent) with { NextDate = later }));
    }

    [Fact]
    public async Task A_change_that_created_transactions_could_get_too_needs_a_choice_and_says_how_many_there_are()
    {
        // The worker is late: it hasn't handled these days yet, but they count.
        var rent = await AddAsync("2027-01-08", unit: IntervalUnit.Weeks);
        var other = await AddAsync("2027-01-15");
        await EditAsync(other, Unchanged(other));

        foreach (var change in (Func<EditRecurringTransactionRequest, EditRecurringTransactionRequest>[])
            [
                unchanged => unchanged with { Amount = -130_000 },
                unchanged => unchanged with { Title = "Flat" },
                unchanged => unchanged with { Description = "Flat 3" },
            ])
        {
            var error = Assert.Single(await _db.CheckAndApplyEditAsync(rent, change(Unchanged(rent)), Euros, Euros, null, Now, TestContext.Current.CancellationToken));
            Assert.Equal(("#/applyTo", "applyTo.missing", 2), (error.Pointer, error.Code, error.Params["count"]));
        }

        Assert.Equal((-120_000, "Rent", null, null), (rent.Amount, rent.Title, rent.Payee, rent.Description));
        await EditAsync(rent, Unchanged(rent) with { Amount = -130_000, ApplyTo = ApplyTo.Future });
        Assert.Equal(-130_000, rent.Amount);
        Assert.Equal("2027-01-08 -120000, 2027-01-15 -120000, 2027-01-15 -120000", await CreatedAsync());
    }

    [Fact]
    public async Task Transfers_dont_count_for_a_new_payee()
    {
        var ct = TestContext.Current.CancellationToken;
        var rent = await AddAsync("2027-01-08", unit: IntervalUnit.Weeks);
        await EditAsync(rent, Unchanged(rent));
        await _db.SaveChangesAsync(ct);
        var created = await _db.Transactions.ToListAsync(ct);
        Assert.Equal(2, created.Count);

        // The edits remove it, because naming one needs PostgreSQL.
        rent.ChangePayee(new Payee { WorkspaceId = Euros.WorkspaceId, Name = "Landlord" });
        await TurnIntoTransferAsync(created[0]);
        Assert.Equal(1, await CountAsync(Unchanged(rent)));
        Assert.Equal(2, await CountAsync(Unchanged(rent) with { Amount = -130_000 }));
        Assert.Equal(2, await CountAsync(Unchanged(rent) with { Title = "Flat" }));

        async Task TurnIntoTransferAsync(Transaction transaction)
        {
            _db.AddOtherSide(transaction, Guid.NewGuid());
            await _db.SaveChangesAsync(ct);
        }

        async Task<object> CountAsync(EditRecurringTransactionRequest request)
        {
            var error = Assert.Single(await _db.CheckAndApplyEditAsync(rent, request, Euros, Euros, null, Now, ct));
            Assert.Equal("applyTo.missing", error.Code);
            return error.Params["count"];
        }
    }

    [Fact]
    public async Task No_choice_is_needed_if_only_the_schedule_end_date_or_Account_changes()
    {
        var rent = await AddAsync("2027-01-15");

        await EditAsync(rent, Unchanged(rent) with
        {
            AccountId = Guid.NewGuid(),
            Title = " Rent ",
            Description = " ",
            IntervalCount = 2,
            NextDate = Day("2027-01-20"),
            EndDate = Day("2027-12-31"),
        });

        Assert.Equal("2027-01-15 -120000", await CreatedAsync());
    }

    [Fact]
    public async Task No_choice_is_needed_if_no_created_transaction_is_left()
    {
        var rent = await AddAsync("2027-01-15");
        await EditAsync(rent, Unchanged(rent));
        _db.Transactions.RemoveRange(_db.Transactions);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);

        await EditAsync(rent, Unchanged(rent) with { Title = "Flat" });

        Assert.Equal("Flat", rent.Title);
    }

    [Fact]
    public async Task Everything_that_is_wrong_is_reported_in_the_order_of_the_form()
    {
        var rent = await AddAsync("2027-01-31");

        var errors = await _db.CheckAndApplyEditAsync(
            rent,
            new(Guid.NewGuid(), 0, null, " ", null, null, null, null, null, new string('p', 101), new string('d', 5_001)),
            Euros,
            null,
            null,
            Now,
            TestContext.Current.CancellationToken);

        Assert.Equal(
            [
                "account.unknown", "amount.missing", "title.missing", "payee.tooLong", "description.tooLong",
                "intervalCount.missing", "intervalUnit.missing", "nextDate.missing",
            ],
            errors.Select(error => error.Code));
    }

    [Fact]
    public async Task The_other_Account_can_change_which_applies_only_to_the_future_and_needs_no_choice()
    {
        var ct = TestContext.Current.CancellationToken;
        var plan = await AddAsync("2027-01-08", unit: IntervalUnit.Weeks);
        var (savings, visa) = (NewAccount("Savings", Euros), NewAccount("Visa", Euros));
        plan.ChangeOtherAccount(savings);

        // The worker is late: both days that were due go to the Account from before the edit.
        await EditAsync(plan, Unchanged(plan) with { OtherAccountId = visa.Id }, visa);
        await _db.SaveChangesAsync(ct);
        Assert.Equal(visa.Id, plan.OtherAccountId);
        Assert.Equal([savings.Id, savings.Id], await OtherSidesAsync());

        await EditAsync(plan, Unchanged(plan) with { OtherAccountId = null, NextDate = Day("2027-01-20") });
        Assert.Null(plan.OtherAccountId);
        await EditAsync(plan, Unchanged(plan) with { OtherAccountId = savings.Id }, savings);
        await _db.SaveChangesAsync(ct);
        Assert.Equal(savings.Id, plan.OtherAccountId);
        Assert.Equal([savings.Id, savings.Id], await OtherSidesAsync());

        Task<List<Guid>> OtherSidesAsync() => _db.OtherSidesOf(_db.CreatedBy(plan.Id)).Select(side => side.AccountId).ToListAsync(ct);
    }

    [Fact]
    public async Task A_new_other_Account_does_not_hide_that_another_change_needs_a_choice()
    {
        var plan = await AddAsync("2027-01-08", unit: IntervalUnit.Weeks);
        var savings = NewAccount("Savings", Euros);

        var error = Assert.Single(await _db.CheckAndApplyEditAsync(
            plan, Changed(), Euros, Euros, savings, Now, TestContext.Current.CancellationToken));
        Assert.Equal(("applyTo.missing", 2), (error.Code, error.Params["count"]));
        Assert.Equal(("Rent", null), (plan.Title, plan.OtherAccountId));
        await EditAsync(plan, Changed() with { ApplyTo = ApplyTo.Future }, savings);
        Assert.Equal(("Plan", savings.Id), (plan.Title, plan.OtherAccountId));

        EditRecurringTransactionRequest Changed() => Unchanged(plan) with { Title = "Plan", OtherAccountId = savings.Id };
    }

    [Fact]
    public async Task The_other_Account_is_checked_against_the_Account_after_the_edit()
    {
        var plan = await AddAsync("2027-01-31");
        var savings = NewAccount("Savings", Euros);

        Assert.Equal(["otherAccount.same", "payee.withOtherAccount"], await CheckAsync(savings.Id, savings, payee: "Bank"));
        Assert.Equal(["otherAccount.unknown"], await CheckAsync(Guid.NewGuid(), null));
        Assert.Equal(["otherAccount.otherWorkspace"], await CheckAsync(Guid.NewGuid(), NewAccount("Hall", Euros with { WorkspaceId = Guid.NewGuid() })));
        Assert.Equal(["otherAccount.otherCurrency"], await CheckAsync(Guid.NewGuid(), NewAccount("Dollars", Euros with { Currency = "USD" })));

        async Task<IEnumerable<string>> CheckAsync(Guid accountId, Account? other, string? payee = null) =>
            (await _db.CheckAndApplyEditAsync(
                plan,
                Unchanged(plan) with { AccountId = accountId, OtherAccountId = other?.Id ?? Guid.NewGuid(), PayeeName = payee },
                Euros,
                Euros,
                other,
                Now,
                TestContext.Current.CancellationToken)).Select(error => error.Code);
    }

    [Fact]
    public async Task Answers_not_found_for_one_in_another_Users_Workspace_whatever_the_input()
    {
        var workspace = new Workspace();
        workspace.Members.Add(new WorkspaceMember { UserId = Guid.NewGuid() });
        _db.Workspaces.Add(workspace);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        var account = new Account { WorkspaceId = workspace.Id, Name = "Checking", Type = AccountType.Checking, Currency = "EUR" };
        _db.Accounts.Add(account);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        var rent = await AddAsync("2027-01-31", accountId: account.Id);

        foreach (var request in (EditRecurringTransactionRequest[])
            [
                Unchanged(rent),
                Unchanged(rent) with { Title = null },
                Unchanged(rent) with { Version = rent.Version + 1 },
            ])
        {
            var result = await new EditRecurringTransactionHandler(_db, TimeProvider.System)
                .HandleAsync(Alice, rent.Id, request, TestContext.Current.CancellationToken);
            Assert.IsType<NotFound>(result.Result);
        }
    }

    private Account NewAccount(string name, AccountScope scope)
    {
        var account = new Account { WorkspaceId = scope.WorkspaceId, Name = name, Type = AccountType.Savings, Currency = scope.Currency };
        _db.Accounts.Add(account);
        return account;
    }

    private static DateOnly Day(string day) => DateOnly.Parse(day, CultureInfo.InvariantCulture);

    /// <summary>What the form sends if the User changes nothing, except that it names no payee.</summary>
    private static EditRecurringTransactionRequest Unchanged(RecurringTransaction recurring) => new(
        recurring.AccountId,
        recurring.Version,
        recurring.Amount,
        recurring.Title,
        recurring.IntervalCount,
        recurring.IntervalUnit,
        recurring.NextDate,
        recurring.EndDate,
        Description: recurring.Description,
        OtherAccountId: recurring.OtherAccountId);

    private async Task EditAsync(RecurringTransaction recurring, EditRecurringTransactionRequest request, Account? other = null) =>
        Assert.Empty(await ErrorsAsync(recurring, request, other));

    /// <summary>Each error's code and the day that its message names.</summary>
    private async Task<string[]> ErrorsAsync(
        RecurringTransaction recurring, EditRecurringTransactionRequest request, Account? other = null) =>
    [
        .. (await _db.CheckAndApplyEditAsync(
            recurring, request, Euros, Euros, other, Now, TestContext.Current.CancellationToken)).Select(error =>
            string.Create(CultureInfo.InvariantCulture, $"{error.Code} {error.Params.Values.Single():yyyy-MM-dd}")),
    ];

    /// <summary>The day and amount of every created transaction.</summary>
    private async Task<string> CreatedAsync()
    {
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return string.Join(", ", _db.Transactions.AsEnumerable().OrderBy(transaction => transaction.Date)
            .Select(transaction => string.Create(CultureInfo.InvariantCulture, $"{transaction.Date:yyyy-MM-dd} {transaction.Amount}")));
    }

    private async Task<RecurringTransaction> AddAsync(
        string next,
        int? originalDay = null,
        IntervalUnit unit = IntervalUnit.Months,
        string? end = null,
        string timeZone = "Europe/Berlin",
        Guid? accountId = null)
    {
        var recurring = new RecurringTransaction
        {
            AccountId = accountId ?? Guid.NewGuid(),
            Amount = -120_000,
            Currency = "EUR",
            Title = "Rent",
            IntervalCount = 1,
            IntervalUnit = unit,
            NextDate = Day(next),
            OriginalDay = originalDay ?? Day(next).Day,
            EndDate = end is null ? null : Day(end),
            TimeZone = timeZone,
        };
        _db.RecurringTransactions.Add(recurring);
        await _db.SaveChangesAsync(TestContext.Current.CancellationToken);
        return recurring;
    }
}
