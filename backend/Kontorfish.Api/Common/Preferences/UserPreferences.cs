namespace Kontorfish.Api.Common.Preferences;

/// <summary>
/// What one User has chosen (ADR 0013). Until they save something, there is no row and everything is automatic.
/// </summary>
/// <remarks>Not part of <c>User</c>, because Identity writes all of a User's columns back at every sign-in.</remarks>
public sealed class UserPreferences
{
    public Guid UserId { get; init; }

    public LanguagePreference Language { get; set; }

    public NumberFormatPreference NumberFormat { get; set; }

    public CurrencyPositionPreference CurrencyPosition { get; set; }

    public CurrencyDisplayPreference CurrencyDisplay { get; set; }
}
