using System.Reflection;
using Microsoft.AspNetCore.Http.Metadata;

namespace Kontorfish.Api.Common.Errors;

/// <summary>Answers 400 with everything that is wrong with the input, and declares it in the OpenAPI document (ADR 0014).</summary>
public sealed class InvalidInput(params IReadOnlyList<InputError> errors) : IResult, IEndpointMetadataProvider
{
    public IReadOnlyList<InputError> Errors { get; } = errors;

    public Task ExecuteAsync(HttpContext httpContext) =>
        TypedResults.Problem(new InvalidInputProblem { Status = StatusCodes.Status400BadRequest, Errors = Errors })
            .ExecuteAsync(httpContext);

    /// <summary>Declares the answer for an endpoint whose return type doesn't name <see cref="InvalidInput"/>.</summary>
    public static IProducesResponseTypeMetadata ResponseMetadata { get; } = new ProducesResponseTypeMetadata(
        StatusCodes.Status400BadRequest, typeof(InvalidInputProblem), ["application/problem+json"]);

    public static void PopulateMetadata(MethodInfo method, EndpointBuilder builder) => builder.Metadata.Add(ResponseMetadata);
}
