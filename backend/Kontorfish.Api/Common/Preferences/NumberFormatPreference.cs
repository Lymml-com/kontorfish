using System.Text.Json.Serialization;

namespace Kontorfish.Api.Common.Preferences;

/// <summary>How numbers are written, named by the separators of the thousands and of the decimal places.</summary>
[JsonConverter(typeof(PreferenceConverter<NumberFormatPreference>))]
public enum NumberFormatPreference
{
    Automatic,

    /// <summary><c>1.234,56</c></summary>
    PointComma,

    /// <summary><c>1,234.56</c></summary>
    CommaPoint,

    /// <summary><c>1 234,56</c></summary>
    SpaceComma,

    /// <summary><c>1'234.56</c></summary>
    ApostrophePoint,
}
