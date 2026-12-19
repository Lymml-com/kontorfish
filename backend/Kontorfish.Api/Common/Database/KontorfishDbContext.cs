using Kontorfish.Api.Common.Authentication;
using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Common.Database;

public sealed class KontorfishDbContext(DbContextOptions<KontorfishDbContext> options)
    : IdentityUserContext<User, Guid>(options), IDataProtectionKeyContext
{
    public DbSet<DataProtectionKey> DataProtectionKeys => Set<DataProtectionKey>();

    public DbSet<FirstSignUp> FirstSignUps => Set<FirstSignUp>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);
        builder.Entity<FirstSignUp>().Property(signUp => signUp.Id).ValueGeneratedNever();
    }
}
