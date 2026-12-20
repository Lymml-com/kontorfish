using System.Reflection;
using System.Text.Json;
using Microsoft.AspNetCore.Http.Metadata;

namespace Kontorfish.Api.Common.Endpoints;

/// <summary>
/// A JSON request body that the handler reads itself, after it has checked access. ASP.NET Core would read it before
/// calling the handler, and answer an invalid one with 400 even if the User must get a 404.
/// </summary>
public sealed class JsonBody<T>(HttpRequest request) : IBindableFromHttpContext<JsonBody<T>>, IEndpointParameterMetadataProvider
    where T : class
{
    /// <summary>The errors to answer with if <see cref="ReadAsync"/> returns <c>null</c>.</summary>
    public Dictionary<string, string[]> Errors { get; } = new() { ["body"] = ["The request isn't valid."] };

    /// <summary>Returns <c>null</c> if the body isn't a valid <typeparamref name="T"/>.</summary>
    public async Task<T?> ReadAsync(CancellationToken cancellationToken)
    {
        if (!request.HasJsonContentType())
        {
            return null;
        }

        try
        {
            return await request.ReadFromJsonAsync<T>(cancellationToken);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    static ValueTask<JsonBody<T>?> IBindableFromHttpContext<JsonBody<T>>.BindAsync(HttpContext context, ParameterInfo parameter) =>
        ValueTask.FromResult<JsonBody<T>?>(new JsonBody<T>(context.Request));

    // Keeps the body in the OpenAPI document.
    static void IEndpointParameterMetadataProvider.PopulateMetadata(ParameterInfo parameter, EndpointBuilder builder) =>
        builder.Metadata.Add(new AcceptsMetadata(["application/json"], typeof(T)));
}
