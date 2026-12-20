using Microsoft.AspNetCore.Identity;

namespace Kontorfish.Api.Common.Authentication;

/// <summary>Adds the upper limit that Identity's <see cref="PasswordOptions"/> lacks.</summary>
internal sealed class PasswordMaximumLengthValidator : IPasswordValidator<User>
{
    public const int MaximumLength = 128;
    public const string ErrorCode = "PasswordTooLong";

    public Task<IdentityResult> ValidateAsync(UserManager<User> manager, User user, string? password) =>
        Task.FromResult(password?.Length > MaximumLength
            ? IdentityResult.Failed(new IdentityError
            {
                Code = ErrorCode,
                Description = $"Passwords must be at most {MaximumLength} characters.",
            })
            : IdentityResult.Success);
}
