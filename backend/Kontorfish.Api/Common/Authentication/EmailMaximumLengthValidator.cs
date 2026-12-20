using Microsoft.AspNetCore.Identity;

namespace Kontorfish.Api.Common.Authentication;

/// <summary>Rejects an email address that doesn't fit the column, which Identity leaves to the database.</summary>
internal sealed class EmailMaximumLengthValidator : IUserValidator<User>
{
    /// <summary>The length of the columns in Identity's own model, for the email address and the user name.</summary>
    public const int MaximumLength = 256;
    public const string ErrorCode = "EmailTooLong";

    public Task<IdentityResult> ValidateAsync(UserManager<User> manager, User user) =>
        Task.FromResult(user.Email?.Length > MaximumLength
            ? IdentityResult.Failed(new IdentityError
            {
                Code = ErrorCode,
                Description = $"Email addresses must be at most {MaximumLength} characters.",
            })
            : IdentityResult.Success);
}
