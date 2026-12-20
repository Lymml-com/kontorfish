using Microsoft.AspNetCore.Mvc;

namespace Kontorfish.Api.Common.Errors;

/// <summary>The body of a 400 for invalid input: Problem Details (RFC 9457) with a list of errors.</summary>
public sealed class InvalidInputProblem : ProblemDetails
{
    public required IReadOnlyList<InputError> Errors { get; init; }
}
