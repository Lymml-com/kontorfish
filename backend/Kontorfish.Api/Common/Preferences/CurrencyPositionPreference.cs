using System.Text.Json.Serialization;

namespace Kontorfish.Api.Common.Preferences;

/// <summary>Where the currency stands, seen from the amount.</summary>
[JsonConverter(typeof(PreferenceConverter<CurrencyPositionPreference>))]
public enum CurrencyPositionPreference
{
    Automatic,

    /// <summary><c>€ 5</c></summary>
    Before,

    /// <summary><c>5 €</c></summary>
    After,
}
