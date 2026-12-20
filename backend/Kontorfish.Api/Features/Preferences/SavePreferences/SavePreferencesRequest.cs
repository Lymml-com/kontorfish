using System.Text.Json.Serialization;
using Kontorfish.Api.Common.Preferences;

namespace Kontorfish.Api.Features.Preferences.SavePreferences;

/// <summary>Replaces all Preferences of the User.</summary>
// Without JsonRequired, a missing Preference would be reset to automatic.
public sealed record SavePreferencesRequest(
    [property: JsonRequired] LanguagePreference Language,
    [property: JsonRequired] NumberFormatPreference NumberFormat,
    [property: JsonRequired] CurrencyPositionPreference CurrencyPosition,
    [property: JsonRequired] CurrencyDisplayPreference CurrencyDisplay);
