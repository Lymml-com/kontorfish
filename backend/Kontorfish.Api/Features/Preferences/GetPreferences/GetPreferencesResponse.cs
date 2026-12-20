using Kontorfish.Api.Common.Preferences;

namespace Kontorfish.Api.Features.Preferences.GetPreferences;

public sealed record GetPreferencesResponse(
    LanguagePreference Language,
    NumberFormatPreference NumberFormat,
    CurrencyPositionPreference CurrencyPosition,
    CurrencyDisplayPreference CurrencyDisplay);
