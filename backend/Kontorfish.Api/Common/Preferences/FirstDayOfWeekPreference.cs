using System.Text.Json.Serialization;

namespace Kontorfish.Api.Common.Preferences;

/// <summary>The first day of the week (ADR 0024). No "Automatic": Monday is first, so it is the zero value and the default.</summary>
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
