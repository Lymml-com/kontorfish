using System.Globalization;
using Kontorfish.Api.Features.Accounts.CreateAccount;

namespace Kontorfish.Api.Tests.Features.Accounts;

public sealed class StartingBalanceTests
{
    [Theory]
    [InlineData("2026-12-30", false)]
    [InlineData("2026-12-31", true)] // Still today in Honolulu.
    [InlineData("2027-01-01", true)]
    [InlineData("2027-01-02", true)] // Tomorrow in UTC, which is today east of it later in the day.
    [InlineData("2027-01-03", false)]
    public void Accepts_only_dates_that_are_today_in_some_time_zone(string date, bool accepted)
    {
        var now = new DateTimeOffset(2027, 1, 1, 9, 0, 0, TimeSpan.Zero);

        var error = new StartingBalance(100, DateOnly.Parse(date, CultureInfo.InvariantCulture)).FindError(now);

        Assert.Equal(accepted, error is null);
    }
}
