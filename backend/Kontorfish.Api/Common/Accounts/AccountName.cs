using System.Diagnostics.CodeAnalysis;
using Kontorfish.Api.Common.Errors;

namespace Kontorfish.Api.Common.Accounts;

/// <summary>The rules for an Account's name, the same for creating and editing one.</summary>
public static class AccountName
{
    public const int MaxLength = 100;

    /// <summary>Trims the name, or says why it is rejected. The request has to call the field <c>name</c>.</summary>
    public static bool TryParse(
        string? input, [NotNullWhen(true)] out string? name, [NotNullWhen(false)] out InputError? error)
    {
        name = input?.Trim();
        error = name switch
        {
            null or "" => new InputError("#/name", "name.missing", "The name is missing."),
            { Length: > MaxLength } => new InputError(
                "#/name",
                "name.tooLong",
                new Dictionary<string, object> { ["max"] = MaxLength },
                $"The name can have at most {MaxLength} characters."),
            _ => null,
        };
        return error is null;
    }
}
