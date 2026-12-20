namespace Kontorfish.Api.Common.Database;

/// <summary>
/// The keys of every PostgreSQL advisory lock Kontorfish takes. Any constant works, as long as they all differ. The
/// integration tests compile this file too, because they take the same locks and the class is internal.
/// </summary>
internal static class AdvisoryLocks
{
    /// <summary>Held by every migration run (ADR 0004). "Kontor" in ASCII.</summary>
    public const long Migrations = 0x4B6F6E746F72;

    /// <summary>"SignUp" in ASCII.</summary>
    public const long FirstSignUp = 0x5369676E5570;

    /// <summary>"Session" in ASCII.</summary>
    public const long FirstSessionKey = 0x53657373696F6E;
}
