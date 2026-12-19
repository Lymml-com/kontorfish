using Kontorfish.Api.Common.Database;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Kontorfish.Api.Common.Authentication;

/// <summary>
/// Records the outcome of a sign-in in one statement that only applies while the User isn't locked. Identity saves the
/// User it loaded before checking the password, so of several simultaneous attempts only one would count.
/// </summary>
/// <remarks>
/// A failed result means that the attempt came too late: the caller must reject it even if the password was right.
/// The given <see cref="User"/> keeps its old values.
/// </remarks>
internal sealed class AtomicLockoutUserManager(
    IUserStore<User> store,
    IOptions<IdentityOptions> options,
    IPasswordHasher<User> passwordHasher,
    IEnumerable<IUserValidator<User>> userValidators,
    IEnumerable<IPasswordValidator<User>> passwordValidators,
    ILookupNormalizer keyNormalizer,
    IdentityErrorDescriber errors,
    IServiceProvider services,
    ILogger<UserManager<User>> logger,
    KontorfishDbContext db)
    : UserManager<User>(store, options, passwordHasher, userValidators, passwordValidators, keyNormalizer, errors, services, logger)
{
    public override async Task<IdentityResult> AccessFailedAsync(User user)
    {
        var lastFailure = Options.Lockout.MaxFailedAccessAttempts - 1;
        var lockoutEnd = DateTimeOffset.UtcNow + Options.Lockout.DefaultLockoutTimeSpan;
        var stamp = NewStamp();
        var counted = await Unlocked(user).ExecuteUpdateAsync(users => users
            .SetProperty(u => u.LockoutEnd, u => u.AccessFailedCount >= lastFailure ? lockoutEnd : u.LockoutEnd)
            .SetProperty(u => u.AccessFailedCount, u => u.AccessFailedCount >= lastFailure ? 0 : u.AccessFailedCount + 1)
            .SetProperty(u => u.ConcurrencyStamp, stamp));
        return ToResult(counted > 0);
    }

    public override async Task<IdentityResult> ResetAccessFailedCountAsync(User user)
    {
        var stamp = NewStamp();
        var reset = await Unlocked(user).Where(u => u.AccessFailedCount > 0).ExecuteUpdateAsync(users => users
            .SetProperty(u => u.AccessFailedCount, 0)
            .SetProperty(u => u.ConcurrencyStamp, stamp));
        return ToResult(reset > 0 || await IsUnlockedNowAsync(user));
    }

    /// <summary>Asks the database, unlike <see cref="UserManager{TUser}.IsLockedOutAsync"/>.</summary>
    public Task<bool> IsUnlockedNowAsync(User user) => Unlocked(user).AnyAsync();

    private IQueryable<User> Unlocked(User user)
    {
        var now = DateTimeOffset.UtcNow;
        return db.Users.Where(u => u.Id == user.Id && (u.LockoutEnd == null || u.LockoutEnd < now));
    }

    // Makes Identity reject a User loaded earlier instead of saving its old failure count and lock.
    private static string NewStamp() => Guid.NewGuid().ToString();

    private IdentityResult ToResult(bool recorded) =>
        recorded ? IdentityResult.Success : IdentityResult.Failed(ErrorDescriber.ConcurrencyFailure());
}
