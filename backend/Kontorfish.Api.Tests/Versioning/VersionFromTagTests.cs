using System.Diagnostics;
using System.Reflection;
using System.Text.RegularExpressions;
using Kontorfish.Api.Features.Health.GetHealth;

namespace Kontorfish.Api.Tests.Versioning;

// ADR 0009: the version comes only from the git tag (`vX.Y.Z`); the informational version keeps the commit SHA.
public sealed partial class VersionFromTagTests
{
    private static readonly string ApiVersion =
        typeof(GetHealthHandler).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()!.InformationalVersion;

    [Fact]
    public void Api_version_is_the_tag_on_a_tagged_commit_and_a_pre_release_otherwise()
    {
        var sha = Git("rev-parse HEAD");
        var tag = Git("tag --points-at HEAD --list v[0-9]*").Split('\n', StringSplitOptions.RemoveEmptyEntries).FirstOrDefault();

        if (tag is not null)
        {
            Assert.Equal($"{tag[1..]}+{sha}", ApiVersion);
        }
        else
        {
            Assert.Matches(PreReleaseVersion(), ApiVersion);
            Assert.EndsWith($"+{sha}", ApiVersion, StringComparison.Ordinal);
        }
    }

    [GeneratedRegex(@"^\d+\.\d+\.\d+-alpha\.0\.\d+\+[0-9a-f]+$")]
    private static partial Regex PreReleaseVersion();

    private static string Git(string arguments)
    {
        var info = new ProcessStartInfo("git", arguments)
        {
            RedirectStandardOutput = true,
            WorkingDirectory = AppContext.BaseDirectory,
        };
        using var git = Process.Start(info)!;
        var output = git.StandardOutput.ReadToEnd();
        git.WaitForExit();
        Assert.Equal(0, git.ExitCode);
        return output.Trim();
    }
}
