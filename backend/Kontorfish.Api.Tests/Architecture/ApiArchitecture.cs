using ArchUnitNET.Loader;
using Kontorfish.Api.Common.Endpoints;

namespace Kontorfish.Api.Tests.Architecture;

/// <summary>The API assembly as ArchUnitNET sees it, loaded once for all architecture tests.</summary>
internal static class ApiArchitecture
{
    public const string FeaturesNamespace = "Kontorfish.Api.Features";
    public const string CommonNamespace = "Kontorfish.Api.Common";

    public static readonly ArchUnitNET.Domain.Architecture Instance =
        new ArchLoader().LoadAssemblies(typeof(IEndpoint).Assembly).Build();
}
