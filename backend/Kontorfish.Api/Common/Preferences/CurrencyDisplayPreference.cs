using System.Text.Json.Serialization;

namespace Kontorfish.Api.Common.Preferences;

/// <summary>How a currency is shown next to an amount.</summary>
[JsonConverter(typeof(PreferenceConverter<CurrencyDisplayPreference>))]
public enum CurrencyDisplayPreference
{
    Automatic,

    /// <summary><c>€</c></summary>
    Symbol,

    /// <summary><c>EUR</c>, the ISO 4217 code</summary>
    Code,
}
