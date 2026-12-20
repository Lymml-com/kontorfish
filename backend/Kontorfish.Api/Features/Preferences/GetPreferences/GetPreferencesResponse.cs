using Kontorfish.Api.Common.Preferences;

namespace Kontorfish.Api.Features.Preferences.GetPreferences;

/// <param name="Language"></param>

/// <param name="NumberFormat"></param>
/// <param name="CurrencyPosition"></param>
/// <param name="CurrencyDisplay"></param>/// <param name="TimeZone">An IANA name, such as <c>Europe/Berlin</c>, or <c>automatic</c>.</param>
public sealed record GetPreferencesResponse(
    LanguagePreference Language,
    NumberFormatPreference NumberFormat,
    CurrencyPositionPreference CurrencyPosition,
    CurrencyDisplayPreference CurrencyDisplay,
    string TimeZone);
