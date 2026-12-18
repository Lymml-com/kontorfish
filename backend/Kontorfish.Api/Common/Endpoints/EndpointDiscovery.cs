using System.Reflection;

namespace Kontorfish.Api.Common.Endpoints;

public static class EndpointDiscovery
{
    public const string ApiPrefix = "/api";

    public static IEndpointRouteBuilder MapDiscoveredEndpoints(this IEndpointRouteBuilder app, Assembly assembly)
    {
        var api = app.MapGroup(ApiPrefix);

        var endpointTypes = assembly.GetTypes()
            .Where(t => t is { IsClass: true, IsAbstract: false } && typeof(IEndpoint).IsAssignableFrom(t));

        foreach (var type in endpointTypes)
        {
            var endpoint = (IEndpoint)Activator.CreateInstance(type)!;
            endpoint.MapEndpoint(api);
        }

        return app;
    }
}
