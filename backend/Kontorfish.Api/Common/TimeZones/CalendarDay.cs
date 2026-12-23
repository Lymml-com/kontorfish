namespace Kontorfish.Api.Common.TimeZones;

public static class CalendarDay
{
    /// <summary>The day it is in the time zone at that moment.</summary>
    public static DateOnly DayAt(this TimeZoneInfo timeZone, DateTimeOffset moment) =>
        DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(moment, timeZone).DateTime);
}
