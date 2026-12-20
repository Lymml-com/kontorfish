using System.Text.Json;
using System.Text.Json.Serialization;

namespace Kontorfish.Api.Common.Preferences;

/// <summary>The language of the web app's texts. The translated ones are named by their language code.</summary>
[JsonConverter(typeof(LanguagePreferenceConverter))]
public enum LanguagePreference
{
    Automatic,
    En,
    De,
}

// Without integers, because any number would be accepted.
internal sealed class LanguagePreferenceConverter()
    : JsonStringEnumConverter<LanguagePreference>(JsonNamingPolicy.CamelCase, allowIntegerValues: false);
