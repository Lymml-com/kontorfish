using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Kontorfish.Api.Features.Payees.GetPayeeOverview;
using Kontorfish.Api.Features.Payees.ListMorePayeeTransactions;
using Kontorfish.Api.Tests.Testing;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.Extensions.Time.Testing;

namespace Kontorfish.Api.Tests.Features.Payees;

/// <summary>Both handlers together, because the second continues where the first left off.</summary>
public sealed class PayeeTransactionsInPartsTests : IDisposable
{
    private static readonly Guid Alice = Guid.NewGuid();
    private static readonly DateOnly Today = new(2026, 12, 23);

    private readonly KontorfishDbContext _db = InMemoryDatabase.Create();

    public void Dispose() => _db.Dispose();

    [Fact]
    public async Task Lists_only_the_payees_transactions_with_their_Accounts_in_two_sections()
    {
        var payee = await _db.AddPayeeAsync(Alice, "Rewe");
        var wallet = AddAccount(payee, "Wallet", "EUR");
        var travel = AddAccount(payee, "Travel", "USD");
        var subscription = Guid.NewGuid();
        Add(wallet, payee, "Yesterday", Today.AddDays(-1), -100);
        Add(travel, payee, "Today", Today, -200, recurringTransactionId: subscription);
        Add(wallet, payee, "In a week", Today.AddDays(7), -300);
        Add(travel, payee, "Tomorrow", Today.AddDays(1), 400);
        Add(wallet, null, "Without a payee", Today, -500);
        await SaveAsync();

        var overview = await ReadAsync(Alice, payee.Id);

        Assert.NotNull(overview);
        Assert.Equal(
            [("Tomorrow", 400, "Travel", "USD", null), ("In a week", -300, "Wallet", "EUR", null)],
            overview.Upcoming.Select(Shown));
        Assert.Equal(
            [("Today", -200, "Travel", "USD", subscription), ("Yesterday", -100, "Wallet", "EUR", null)],
            overview.Transactions.Select(Shown));
        Assert.Equal(wallet.Id, overview.Transactions[1].Account.Id);
        Assert.Null(overview.MoreUpcoming);
        Assert.Null(overview.MoreTransactions);

        static (string?, long, string, string, Guid?) Shown(PayeeTransaction transaction) =>
            (transaction.Title, transaction.Amount, transaction.Account.Name, transaction.Account.Currency, transaction.RecurringTransactionId);
    }

    [Theory]
    [InlineData(-1)]
    [InlineData(1)]
    public async Task The_parts_of_a_section_list_each_transaction_once_in_order(int direction)
    {
        var payee = await _db.AddPayeeAsync(Alice, "Rewe");
        Account[] accounts = [AddAccount(payee, "Wallet", "EUR"), AddAccount(payee, "Checking", "EUR")];
        List<string?> expected = [];
        for (var i = 0; i < 120; i++)
        {
            // Two a day, of which the one entered last comes first.
            Add(accounts[i % 2], payee, $"{i}", Today.AddDays(direction * (1 + (i / 2))), -1, DateTimeOffset.UnixEpoch.AddMinutes(120 - i));
            expected.Add($"{i}");
        }

        await SaveAsync();

        var overview = (await ReadAsync(Alice, payee.Id))!;
        var (first, after) = direction < 0
            ? (overview.Transactions, overview.MoreTransactions)
            : (overview.Upcoming, overview.MoreUpcoming);
        var second = await MoreAsync(payee.Id, after);
        var third = await MoreAsync(payee.Id, second.More);

        Assert.Equal((50, 50, 20), (first.Count, second.Transactions.Count, third.Transactions.Count));
        Assert.Equal(
            expected,
            [.. first.Select(t => t.Title), .. second.Transactions.Select(t => t.Title), .. third.Transactions.Select(t => t.Title)]);
        Assert.Null(third.More);
        Assert.Equal(["Wallet", "Checking"], third.Transactions.Take(2).Select(transaction => transaction.Account.Name));
    }

    [Theory]
    [InlineData(-1)]
    [InlineData(1)]
    public async Task Further_parts_stay_within_the_period_up_to_today_but_not_after_it(int direction)
    {
        var payee = await _db.AddPayeeAsync(Alice, "Rewe");
        var wallet = AddAccount(payee, "Wallet", "EUR");
        for (var i = 1; i <= 70; i++)
        {
            Add(wallet, payee, $"{i}", Today.AddDays(direction * i), -1);
        }

        await SaveAsync();
        var period = new Period(Today.AddDays(-60), Today.AddDays(-2));

        var overview = (await ReadAsync(Alice, payee.Id, period))!;
        var more = await MoreAsync(payee.Id, direction < 0 ? overview.MoreTransactions : overview.MoreUpcoming, period);

        Assert.Equal(direction < 0 ? ("52", "60") : ("51", "70"), (more.Transactions[0].Title, more.Transactions[^1].Title));
        Assert.Null(more.More);
    }

    [Fact]
    public async Task Rejects_a_further_part_of_a_period_that_ends_before_it_starts()
    {
        var payee = await _db.AddPayeeAsync(Alice, "Rewe");

        var answer = await HandleMoreAsync(payee.Id, "nonsense", new Period(Today, Today.AddDays(-1)));

        Assert.Equal(
            ["after.invalid", "period.endBeforeStart"],
            Assert.IsType<InvalidInput>(answer.Result).Errors.Select(error => error.Code));
    }

    [Fact]
    public async Task Another_Users_payee_is_not_found_whatever_the_position()
    {
        var bob = Guid.NewGuid();
        var payee = await _db.AddPayeeAsync(bob, "Doctor");
        var account = AddAccount(payee, "Wallet", "EUR");
        for (var i = 0; i < 51; i++)
        {
            Add(account, payee, "Visit", Today.AddDays(-i), -1);
        }

        await SaveAsync();
        var after = (await ReadAsync(bob, payee.Id))!.MoreTransactions;

        Assert.NotNull(after);
        Assert.IsType<NotFound>((await HandleMoreAsync(payee.Id, after)).Result);
        Assert.IsType<NotFound>((await HandleMoreAsync(payee.Id, "nonsense")).Result);
    }

    [Fact]
    public async Task Rejects_a_position_that_no_list_returned() =>
        Assert.IsType<InvalidInput>((await HandleMoreAsync((await _db.AddPayeeAsync(Alice, "Rewe")).Id, "nonsense")).Result);

    private async Task<GetPayeeOverviewResponse?> ReadAsync(Guid userId, Guid payeeId, Period period = default) =>
        ((await new GetPayeeOverviewHandler(_db, new FakeTimeProvider(new DateTimeOffset(Today, new TimeOnly(12, 0), TimeSpan.Zero)))
            .HandleAsync(userId, payeeId, "UTC", period, TestContext.Current.CancellationToken)).Result as Ok<GetPayeeOverviewResponse>)?.Value;

    private Task<Results<Ok<ListMorePayeeTransactionsResponse>, NotFound, InvalidInput>> HandleMoreAsync(
        Guid payeeId, string? after, Period period = default) =>
        new ListMorePayeeTransactionsHandler(_db).HandleAsync(Alice, payeeId, after, period, TestContext.Current.CancellationToken);

    private async Task<ListMorePayeeTransactionsResponse> MoreAsync(Guid payeeId, string? after, Period period = default) =>
        Assert.IsType<Ok<ListMorePayeeTransactionsResponse>>((await HandleMoreAsync(payeeId, after, period)).Result).Value!;

    private Account AddAccount(Payee payee, string name, string currency) =>
        _db.Accounts.Add(new Account { WorkspaceId = payee.WorkspaceId, Name = name, Type = AccountType.Checking, Currency = currency }).Entity;

    private static void Add(
        Account account,
        Payee? payee,
        string title,
        DateOnly date,
        long amount,
        DateTimeOffset? createdAt = null,
        Guid? recurringTransactionId = null) =>
        account.Transactions.Add(new Transaction
        {
            RecurringTransactionId = recurringTransactionId,
            Type = TransactionType.Ordinary,
            Date = date,
            Amount = amount,
            Currency = account.Currency,
            Title = title,
            Payee = payee,
            CreatedAt = createdAt ?? DateTimeOffset.UnixEpoch,
            TimeZone = "UTC",
        });

    private Task<int> SaveAsync() => _db.SaveChangesAsync(TestContext.Current.CancellationToken);
}
