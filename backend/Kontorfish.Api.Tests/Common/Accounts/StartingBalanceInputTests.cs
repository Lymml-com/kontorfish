using System.Globalization;
using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Features.Transactions.AddStartingBalance;

namespace Kontorfish.Api.Tests.Common.Accounts;

public sealed class StartingBalanceInputTests
{
    private static readonly DateTimeOffset Now = new(2027, 1, 1, 10, 30, 0, TimeSpan.Zero);

    [Theory]
    [InlineData("Pacific/Pago_Pago", "2026-12-31")]
    [InlineData("Europe/Berlin", "2027-01-01")]
    [InlineData("Pacific/Kiritimati", "2027-01-02")]
    public void The_latest_day_is_today_in_the_time_zone(string timeZone, string day)
    {
        var today = DateOnly.Parse(day, CultureInfo.InvariantCulture);

        Assert.Empty(ErrorsOf(new(-350, today, timeZone)));
        Assert.Equal(["date.tooLate"], ErrorsOf(new(-350, today.AddDays(1), timeZone)));
    }

    [Fact]
    public void Everything_that_is_wrong_is_reported_at_once() =>
        Assert.Equal(["amount.zero", "date.missing", "timeZone.unknown"], ErrorsOf(new(0, null, "Mars/Olympus_Mons")));

    private static IEnumerable<string> ErrorsOf(AddStartingBalanceRequest input)
    {
        input.TryRead("EUR", Now, out _, out var errors);
        return errors.Select(error => error.Code);
    }
}
