namespace Kontorfish.Api.Common.Preferences;

/// <summary>
/// What one User has chosen (ADR 0013). Until they save something, there is no row and everything is automatic,
/// except for the first day of the week, which is Monday (ADR 0024).
/// </summary>
/// <remarks>Not part of <c>User</c>, because Identity writes all of a User's columns back at every sign-in.</remarks>
public sealed class UserPreferences
{
    /// <summary>The time zone of the device in use. No enum like the other Preferences, because it has hundreds of values.</summary>
    public const string AutomaticTimeZone = "automatic";

    public Guid UserId { get; init; }

    public LanguagePreference Language { get; set; }

    public NumberFormatPreference NumberFormat { get; set; }

    public CurrencyPositionPreference CurrencyPosition { get; set; }

    public CurrencyDisplayPreference CurrencyDisplay { get; set; }

    public DateFormatPreference DateFormat { get; set; }

    /// <summary>An IANA name, such as <c>Europe/Berlin</c>, or <see cref="AutomaticTimeZone"/>.</summary>
    public string TimeZone { get; set; } = AutomaticTimeZone;

    public FirstDayOfWeekPreference FirstDayOfWeek { get; set; }
}
