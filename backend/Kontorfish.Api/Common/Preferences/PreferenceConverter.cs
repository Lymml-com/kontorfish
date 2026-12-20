using System.Text.Json;
using System.Text.Json.Serialization;

namespace Kontorfish.Api.Common.Preferences;

/// <summary>Reads and writes a Preference by its name, such as <c>automatic</c>.</summary>
// Without integers, because any number would be accepted.
internal sealed class PreferenceConverter<TPreference>()
    : JsonStringEnumConverter<TPreference>(JsonNamingPolicy.CamelCase, allowIntegerValues: false)
    where TPreference : struct, Enum;
