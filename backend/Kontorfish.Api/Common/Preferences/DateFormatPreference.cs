using System.Text.Json.Serialization;

namespace Kontorfish.Api.Common.Preferences;

/// <summary>How calendar days are written, named by the order of their parts and the separator between them.</summary>
[JsonConverter(typeof(PreferenceConverter<DateFormatPreference>))]
public enum DateFormatPreference
{
    Automatic,

    /// <summary><c>31.12.2026</c></summary>
    DayMonthYearPoint,

    /// <summary><c>31/12/2026</c></summary>
    DayMonthYearSlash,

    /// <summary><c>12/31/2026</c></summary>
    MonthDayYearSlash,

    /// <summary><c>2026-12-31</c></summary>
    YearMonthDay,
}
