using System.Globalization;
using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Features.Accounts.CreateAccount;

namespace Kontorfish.Api.Tests.Features.Accounts;

public sealed class StartingBalanceTests
{
    private static readonly DateTimeOffset Now = new(2027, 1, 1, 10, 30, 0, TimeSpan.Zero);

    [Theory]
    [InlineData("Pacific/Pago_Pago", "2026-12-31")]
    [InlineData("UTC", "2027-01-01")]
    [InlineData("Europe/Berlin", "2027-01-01")]
    [InlineData("Pacific/Kiritimati", "2027-01-02")]
    public void The_opening_transaction_counts_from_the_day_it_is_in_the_time_zone(string timeZone, string date)
    {
        Assert.True(new StartingBalance(100, timeZone).TryCreateOpening(Now, "EUR", out var opening, out _));

        Assert.Equal(DateOnly.Parse(date, CultureInfo.InvariantCulture), opening.Date);
        Assert.Equal((Now, timeZone), (opening.CreatedAt, opening.TimeZone));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("Mars/Olympus_Mons")]
    [InlineData("+01:00")]
    [InlineData("Europe/Berlin\0")]
    [InlineData("W. Europe Standard Time")] // Windows' name, which a later reader might not know.
    [InlineData("utc")]
    [InlineData("localtime")]
    [InlineData("Factory")]
    [InlineData("posixrules")]
    [InlineData("right/Europe/Berlin")]
    [InlineData("../zoneinfo/Europe/Berlin")]
    [InlineData("/usr/share/zoneinfo/Europe/Berlin")]
    public void Only_IANA_time_zones_are_accepted(string? timeZone)
    {
        Assert.False(new StartingBalance(100, timeZone!).TryCreateOpening(Now, "EUR", out _, out var errors));

        Assert.Equal("timeZone.unknown", Assert.Single(errors).Code);
    }

    [Theory]
    [InlineData(Transaction.MaxAmount, true)]
    [InlineData(-Transaction.MaxAmount, true)]
    [InlineData(Transaction.MaxAmount + 1, false)]
    [InlineData(long.MinValue, false)]
    public void The_amount_is_limited(long amount, bool accepted) =>
        Assert.Equal(accepted, new StartingBalance(amount, "UTC").TryCreateOpening(Now, "EUR", out _, out _));
}
