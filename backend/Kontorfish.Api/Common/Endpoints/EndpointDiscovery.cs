using System.Reflection;

namespace Kontorfish.Api.Common.Endpoints;

public static class EndpointDiscovery
{
    public const string ApiPrefix = "/api";

    public static IEndpointRouteBuilder MapDiscoveredEndpoints(this IEndpointRouteBuilder app, Assembly assembly)
    {
        var api = app.MapGroup(ApiPrefix);

        foreach (var type in FindEndpointTypes(assembly))
        {
            var endpoint = (IEndpoint)Activator.CreateInstance(type)!;
            endpoint.MapEndpoint(api);
        }

        return app;
    }

    /// <summary>Unknown paths under <c>/api</c> are the API's own 404s (401 without a session), so no later catch-all route renders them.</summary>
    public static IEndpointRouteBuilder MapApiNotFound(this IEndpointRouteBuilder app)
    {
        app.Map($"{ApiPrefix}/{{**path}}", () => Results.NotFound());
        return app;
    }

    public static IEnumerable<Type> FindEndpointTypes(Assembly assembly) =>
        assembly.GetTypes()
            .Where(t => t is { IsClass: true, IsAbstract: false } && typeof(IEndpoint).IsAssignableFrom(t));
}
