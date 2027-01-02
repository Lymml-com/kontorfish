using System.Text.Json.Serialization;

namespace Kontorfish.Api.Common.Preferences;

/// <summary>The day on which weeks start. It has no automatic value and is Monday by default (ADR 0024).</summary>
// Not DayOfWeek, whose first and therefore default value is Sunday.
[JsonConverter(typeof(PreferenceConverter<FirstDayOfWeekPreference>))]
public enum FirstDayOfWeekPreference
{
    Monday,
    Tuesday,
    Wednesday,
    Thursday,
    Friday,
    Saturday,
    Sunday,
}
