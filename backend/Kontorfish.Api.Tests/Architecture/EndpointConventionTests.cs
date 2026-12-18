using System.Text.RegularExpressions;
using ArchUnitNET.xUnitV3;
using Kontorfish.Api.Common.Endpoints;
using static ArchUnitNET.Fluent.ArchRuleDefinition;

namespace Kontorfish.Api.Tests.Architecture;

/// <summary>Endpoints are found by <see cref="EndpointDiscovery"/>, so a slice that breaks these rules is never mapped.</summary>
public class EndpointConventionTests
{
    private const string UseCaseNamespace = $@"^{ApiArchitecture.FeaturesNamespace}\.[^.]+\.[^.]+$";

    private static readonly Type[] ApiTypes = typeof(IEndpoint).Assembly.GetTypes();

    [Fact]
    public void Endpoints_are_public_sealed_classes_named_Endpoint_in_a_use_case_folder() =>
        Classes().That().ImplementInterface(typeof(IEndpoint))
            .Should().BePublic()
            .AndShould().BeSealed()
            .AndShould().HaveNameEndingWith("Endpoint")
            .AndShould().ResideInNamespaceMatching(UseCaseNamespace)
            .Check(ApiArchitecture.Instance);

    [Fact]
    public void Classes_named_Endpoint_implement_IEndpoint() =>
        Classes().That().HaveNameEndingWith("Endpoint")
            .Should().ImplementInterface(typeof(IEndpoint))
            .Because("only IEndpoint implementations are discovered and mapped")
            .WithoutRequiringPositiveResults()
            .Check(ApiArchitecture.Instance);

    [Fact]
    public void Endpoints_have_a_public_parameterless_constructor()
    {
        var withoutConstructor = DiscoverableEndpoints()
            .Where(t => t.GetConstructor(Type.EmptyTypes) is null)
            .Select(t => t.FullName);

        Assert.Empty(withoutConstructor);
    }

    [Fact]
    public void Every_use_case_folder_has_exactly_one_endpoint()
    {
        var endpointsPerUseCase = DiscoverableEndpoints().ToLookup(t => t.Namespace);
        var useCases = ApiTypes
            .Where(t => t.Namespace is not null && Regex.IsMatch(t.Namespace, UseCaseNamespace))
            .Select(t => t.Namespace!)
            .Distinct();

        var wrongCount = useCases
            .Where(ns => endpointsPerUseCase[ns].Count() != 1)
            .Select(ns => $"{ns}: {endpointsPerUseCase[ns].Count()} endpoints");

        Assert.Empty(wrongCount);
    }

    private static IEnumerable<Type> DiscoverableEndpoints() =>
        ApiTypes.Where(t => t is { IsClass: true, IsAbstract: false } && typeof(IEndpoint).IsAssignableFrom(t));
}
