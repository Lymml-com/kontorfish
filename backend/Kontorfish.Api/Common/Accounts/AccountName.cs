using System.Diagnostics.CodeAnalysis;

namespace Kontorfish.Api.Common.Accounts;

/// <summary>The rules for an Account's name, the same for creating and editing one.</summary>
public static class AccountName
{
    public const int MaxLength = 100;

    /// <summary>Trims the name, or says why it is rejected.</summary>
    public static bool TryParse(
        string? input, [NotNullWhen(true)] out string? name, [NotNullWhen(false)] out string? error)
    {
        name = input?.Trim();
        error = name switch
        {
            null or "" => "Enter a name.",
            { Length: > MaxLength } => $"The name can have at most {MaxLength} characters.",
            _ => null,
        };
        return error is null;
    }
}
