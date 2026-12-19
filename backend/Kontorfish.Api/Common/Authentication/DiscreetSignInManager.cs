using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;

namespace Kontorfish.Api.Common.Authentication;

/// <summary>
/// Makes every failed password sign-in look the same. Identity reports a locked User as such, and hashes no
/// password for a locked User or an unknown email address; either would reveal which addresses exist.
/// </summary>
internal sealed class DiscreetSignInManager(
    AtomicLockoutUserManager userManager,
    IHttpContextAccessor contextAccessor,
    IUserClaimsPrincipalFactory<User> claimsFactory,
    IOptions<IdentityOptions> options,
    ILogger<SignInManager<User>> logger,
    IAuthenticationSchemeProvider schemes,
    IUserConfirmation<User> confirmation)
    : SignInManager<User>(userManager, contextAccessor, claimsFactory, options, logger, schemes, confirmation)
{
    public override async Task<SignInResult> PasswordSignInAsync(
        string userName, string password, bool isPersistent, bool lockoutOnFailure)
    {
        var user = await UserManager.FindByNameAsync(userName);
        if (user is null || await IsLockedOut(user))
        {
            // Takes as long as checking a password.
            UserManager.PasswordHasher.HashPassword(new User(), password);
            return SignInResult.Failed;
        }

        var result = await PasswordSignInAsync(user, password, isPersistent, lockoutOnFailure);
        return result.IsLockedOut ? SignInResult.Failed : result;
    }

    public override async Task<SignInResult> CheckPasswordSignInAsync(User user, string password, bool lockoutOnFailure)
    {
        var result = await base.CheckPasswordSignInAsync(user, password, lockoutOnFailure);
        // While a two-factor code is missing, Identity doesn't reset the failures, which would also have checked the lock.
        return result.Succeeded && await IsTwoFactorEnabledAsync(user) && !await userManager.IsUnlockedNowAsync(user)
            ? SignInResult.Failed
            : result;
    }
}
