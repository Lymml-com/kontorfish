using System.Reflection;
using System.Text.RegularExpressions;

namespace Kontorfish.Api.Tests.Versioning;

// ADR 0009: MinVer sets the SemVer version from the git tag; the informational version adds the commit SHA.
public sealed partial class InformationalVersionTests
{
    [Fact]
    public void Api_informational_version_is_SemVer_plus_the_commit_sha()
    {
        var version = typeof(Program).Assembly
            .GetCustomAttribute<AssemblyInformationalVersionAttribute>()!.InformationalVersion;

        Assert.Matches(SemVerWithCommit(), version);
    }

    // SHA-1 (40 hex digits, GitHub) or SHA-256 (64) object names.
    [GeneratedRegex(@"^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?\+[0-9a-f]{40}([0-9a-f]{24})?$")]
    private static partial Regex SemVerWithCommit();
}
