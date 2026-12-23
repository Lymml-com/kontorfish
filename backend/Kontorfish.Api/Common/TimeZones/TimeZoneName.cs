using System.Diagnostics.CodeAnalysis;
using Kontorfish.Api.Common.Errors;

namespace Kontorfish.Api.Common.TimeZones;

/// <summary>The rules for the name of a time zone in a request: an IANA name, such as <c>Europe/Berlin</c>.</summary>
public static class TimeZoneName
{
    /// <summary>Finds the time zone, or says why the name is rejected.</summary>
    /// <param name="name">The name from the request.</param>
    /// <param name="field">JSON Pointer to the field that holds the name.</param>
    /// <param name="timeZone">The time zone, if the name is known.</param>
    /// <param name="error">Why the name is rejected, otherwise.</param>
    public static bool TryFind(
        string? name, string field, [NotNullWhen(true)] out TimeZoneInfo? timeZone, [NotNullWhen(false)] out InputError? error)
    {
        timeZone = null;
        var known = !string.IsNullOrEmpty(name)
            && !IsNoTimeZone(name)
            && TimeZoneInfo.TryFindSystemTimeZoneById(name, out timeZone)
            && timeZone.HasIanaId
            // .NET finds a time zone it has already loaded in any case, but a browser or a later reader may not.
            && timeZone.Id == name;
        error = known
            ? null
            : new InputError(field, "timeZone.unknown", "The time zone isn't a known IANA name, such as Europe/Berlin.");
        return known;
    }

    /// <summary>
    /// For reading, where a page must not fail because of the time zone: UTC if the name is missing or unknown, as the
    /// web server does (ADR 0013).
    /// </summary>
    public static TimeZoneInfo FindOrUtc(string? name) =>
        TryFind(name, "", out var timeZone, out _) ? timeZone : TimeZoneInfo.Utc;

    /// <summary>
    /// .NET also finds IANA's placeholder <c>Factory</c>, and other files that Linux keeps next to its time zones.
    /// </summary>
    private static bool IsNoTimeZone(string name) =>
        name is "Factory" or "localtime" or "posixrules" || name.StartsWith("right/", StringComparison.Ordinal);
}
