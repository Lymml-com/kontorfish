using Kontorfish.Api.Common.TimeZones;

namespace Kontorfish.Api.Tests.Common.TimeZones;

public sealed class TimeZoneNameTests
{
    [Theory]
    [InlineData("Pacific/Kiritimati", "Pacific/Kiritimati")]
    [InlineData(null, "UTC")]
    [InlineData("", "UTC")]
    [InlineData("Mars/Olympus_Mons", "UTC")]
    [InlineData("+05:00", "UTC")]
    [InlineData("../zoneinfo/Europe/Berlin", "UTC")]
    public void Reading_uses_UTC_instead_of_a_name_that_is_missing_or_unknown(string? name, string timeZone) =>
        Assert.Equal(timeZone, TimeZoneName.FindOrUtc(name).Id);
}
