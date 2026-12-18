namespace Kontorfish.Api.Common.Database;

/// <summary>
/// The advisory lock every migration run holds (ADR 0004). The integration tests compile this file too,
/// so they take the same lock without referencing the API.
/// </summary>
internal static class MigrationLock
{
    /// <summary>"Kontor" in ASCII.</summary>
    public const long Key = 0x4B6F6E746F72;
}
