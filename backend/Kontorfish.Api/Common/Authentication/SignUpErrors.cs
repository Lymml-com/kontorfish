using Kontorfish.Api.Common.Errors;
using Microsoft.AspNetCore.Identity;

namespace Kontorfish.Api.Common.Authentication;

/// <summary>Converts the errors of Identity's register endpoint, a dictionary of codes and descriptions (ADR 0014).</summary>
internal static class SignUpErrors
{
    public static IReadOnlyList<InputError> From(IDictionary<string, string[]> identityErrors, PasswordOptions rules) =>
        [.. identityErrors.Select(error => new InputError(
            error.Key.StartsWith("Password", StringComparison.Ordinal) ? "#/password" : "#/email",
            error.Key,
            GetParams(error.Key, rules),
            string.Join(" ", error.Value)))];

    private static Dictionary<string, object> GetParams(string code, PasswordOptions rules) => code switch
    {
        nameof(IdentityErrorDescriber.PasswordTooShort) => new() { ["min"] = rules.RequiredLength },
        PasswordMaximumLengthValidator.ErrorCode => new() { ["max"] = PasswordMaximumLengthValidator.MaximumLength },
        EmailMaximumLengthValidator.ErrorCode => new() { ["max"] = EmailMaximumLengthValidator.MaximumLength },
        _ => [],
    };
}
