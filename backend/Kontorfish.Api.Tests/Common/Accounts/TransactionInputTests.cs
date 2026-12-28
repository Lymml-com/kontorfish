using System.Globalization;
using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Features.Transactions.CreateTransaction;

namespace Kontorfish.Api.Tests.Common.Accounts;

public sealed class TransactionInputTests
{
    private static readonly DateTimeOffset Now = new(2027, 1, 1, 10, 30, 0, TimeSpan.Zero);

    private static readonly CreateTransactionRequest Coffee = new(-350, new DateOnly(2026, 12, 1), "Coffee", "UTC");

    [Theory]
    [InlineData("Pacific/Pago_Pago", "2036-12-31")]
    [InlineData("Europe/Berlin", "2037-01-01")]
    [InlineData("Pacific/Kiritimati", "2037-01-02")]
    public void The_latest_day_is_10_years_after_today_in_the_time_zone(string timeZone, string day)
    {
        var latest = DateOnly.Parse(day, CultureInfo.InvariantCulture);

        Assert.Empty(ErrorsOf(Coffee with { Date = latest, TimeZone = timeZone }));
        Assert.Equal(["date.tooLate"], ErrorsOf(Coffee with { Date = latest.AddDays(1), TimeZone = timeZone }));
    }

    [Fact]
    public void The_earliest_day_is_in_1900()
    {
        Assert.Empty(ErrorsOf(Coffee with { Date = new DateOnly(1900, 1, 1) }));
        Assert.Equal(["date.tooEarly"], ErrorsOf(Coffee with { Date = new DateOnly(1899, 12, 31) }));
    }

    [Fact]
    public void Everything_that_is_wrong_is_reported_in_the_order_of_the_form()
    {
        var tooLong = new CreateTransactionRequest(
            0, null, new string('t', 101), "Mars/Olympus_Mons", null, new string('p', 101), new string('d', 5_001));

        Assert.Equal(
            ["amount.zero", "date.missing", "title.tooLong", "payee.tooLong", "description.tooLong", "timeZone.unknown"],
            ErrorsOf(tooLong));
        Assert.Equal(["amount.missing", "title.missing"], ErrorsOf(Coffee with { Amount = null, Title = " \t " }));
        Assert.Equal(["amount.tooLarge"], ErrorsOf(Coffee with { Amount = long.MinValue }));
    }

    [Fact]
    public void Titles_and_payees_are_trimmed_and_blank_texts_left_out()
    {
        Assert.Equal(
            new TransactionDetails(-350, new DateOnly(2026, 12, 1), "Coffee", new PayeeReference(null, "Corner shop"), " With milk\n"),
            Read(Coffee with { Title = " Coffee ", PayeeName = "\tCorner shop ", Description = " With milk\n" }));
        Assert.Equal(
            new TransactionDetails(-350, new DateOnly(2026, 12, 1), "Coffee", null, null),
            Read(Coffee with { PayeeName = " ", Description = " \n" }));
    }

    [Fact]
    public void A_payee_is_named_by_its_ID_or_by_its_name()
    {
        var id = Guid.NewGuid();

        Assert.Equal(new PayeeReference(id, null), Read(Coffee with { PayeeId = id })?.Payee);
        // A blank name is as good as none.
        Assert.Equal(new PayeeReference(id, null), Read(Coffee with { PayeeId = id, PayeeName = " " })?.Payee);
        Assert.Equal(["payee.idAndName"], ErrorsOf(Coffee with { PayeeId = id, PayeeName = "Corner shop" }));
        Assert.Equal(["payee.withOtherAccount"], ErrorsOf(Coffee with { PayeeId = id, OtherAccountId = id }));
        Assert.Equal(["payee.withOtherAccount"], ErrorsOf(Coffee with { PayeeName = "Corner shop", OtherAccountId = id }));
        Assert.Empty(ErrorsOf(Coffee with { PayeeName = " ", OtherAccountId = id }));
    }

    private static TransactionDetails? Read(CreateTransactionRequest input)
    {
        Assert.True(input.TryRead("EUR", Now, out var details, out _));
        return details;
    }

    private static IEnumerable<string> ErrorsOf(CreateTransactionRequest input)
    {
        input.TryRead("EUR", Now, out _, out var errors);
        return errors.Select(error => error.Code);
    }
}
