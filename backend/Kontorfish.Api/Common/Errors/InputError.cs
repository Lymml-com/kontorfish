using System.Diagnostics.CodeAnalysis;
using System.Text.Json.Serialization;

namespace Kontorfish.Api.Common.Errors;

/// <summary>Why a value in the request was rejected.</summary>
/// <param name="Pointer">JSON Pointer to the field in the request's body, such as <c>#/name</c>.</param>
/// <param name="Code">Identifies the error and never changes its meaning, such as <c>name.tooLong</c>.</param>
/// <param name="Params">The values a message about this error needs, such as the maximum length.</param>
/// <param name="Detail">A description in English. Its wording may change at any time.</param>
[SuppressMessage("Naming", "CA1720:Identifier contains type name", Justification = "ADR 0014 sets the name of the field.")]
[method: JsonConstructor] // Makes every field required in the OpenAPI document.
public sealed record InputError(string Pointer, string Code, IReadOnlyDictionary<string, object> Params, string Detail)
{
    public InputError(string pointer, string code, string detail)
        : this(pointer, code, new Dictionary<string, object>(), detail)
    {
    }
}
