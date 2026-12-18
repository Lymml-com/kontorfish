using System.Text.Json;
using Kontorfish.Api.Common.Endpoints;

namespace Kontorfish.Api.Tests.Architecture;

/// <summary>ADR 0005: a slice calls its handler directly, so no mediator library is referenced.</summary>
public sealed class NoMediatorTests
{
    // Libraries whose name doesn't contain "mediat" but which are used as one.
    private static readonly string[] KnownMediators = ["LiteBus", "DispatchR", "Immediate.Handlers"];

    [Fact]
    public void The_API_does_not_reference_a_mediator_library()
    {
        var mediators = ApiDependencies().Where(IsMediator);

        Assert.Empty(mediators);
    }

    private static bool IsMediator(string library) =>
        library.Contains("mediat", StringComparison.OrdinalIgnoreCase)
        || KnownMediators.Any(m => library.StartsWith(m, StringComparison.OrdinalIgnoreCase));

    /// <summary>Every package and project in the API's dependency closure, read from its deps.json.</summary>
    private static List<string> ApiDependencies()
    {
        var depsFile = Path.ChangeExtension(typeof(IEndpoint).Assembly.Location, ".deps.json");
        using var deps = JsonDocument.Parse(File.ReadAllText(depsFile));
        return deps.RootElement.GetProperty("libraries").EnumerateObject()
            .Select(library => library.Name.Split('/')[0])
            .ToList();
    }
}
