using ArchUnitNET.Fluent.Slices;
using ArchUnitNET.xUnitV3;
using static ArchUnitNET.Fluent.ArchRuleDefinition;

namespace Kontorfish.Api.Tests.Architecture;

public sealed class SliceIsolationTests
{
    private const string Features = ApiArchitecture.FeaturesNamespace;
    private const string Common = ApiArchitecture.CommonNamespace;

    [Fact]
    public void Slices_do_not_depend_on_each_other() =>
        SliceRuleDefinition.Slices()
            .Matching($"{Features}.(*).(*)..")
            .Should().NotDependOnEachOther()
            .Check(ApiArchitecture.Instance);

    [Fact]
    public void Feature_code_lives_in_a_use_case_folder() =>
        Types().That().ResideInNamespaceMatching($@"^{Features}(\..*)?$")
            .Should().ResideInNamespaceMatching($@"^{Features}\.[^.]+\.[^.]+(\..*)?$")
            .Because("code shared between slices belongs in Common, not in Features or a feature folder")
            .WithoutRequiringPositiveResults()
            .Check(ApiArchitecture.Instance);

    [Fact]
    public void Shared_code_does_not_depend_on_slices() =>
        Types().That().ResideInNamespaceMatching($@"^{Common}(\..*)?$")
            .Should().NotDependOnAny(Types().That().ResideInNamespaceMatching($@"^{Features}(\..*)?$"))
            .Because("Common is shared by every slice, so it cannot reach into one")
            .Check(ApiArchitecture.Instance);
}
