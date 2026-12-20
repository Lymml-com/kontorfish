using System.Text.Json.Serialization;

namespace Kontorfish.Api.Common.Preferences;

/// <summary>The language of the web app's texts. The translated ones are named by their language code.</summary>
[JsonConverter(typeof(PreferenceConverter<LanguagePreference>))]
public enum LanguagePreference
{
    Automatic,
    En,
    De,
}
