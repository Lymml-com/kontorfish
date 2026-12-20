using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Workspaces;
using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Common.Database;

public sealed class KontorfishDbContext(DbContextOptions<KontorfishDbContext> options)
    : IdentityUserContext<User, Guid>(options), IDataProtectionKeyContext
{
    public DbSet<DataProtectionKey> DataProtectionKeys => Set<DataProtectionKey>();

    public DbSet<FirstSignUp> FirstSignUps => Set<FirstSignUp>();

    public DbSet<Workspace> Workspaces => Set<Workspace>();

    public DbSet<WorkspaceMember> WorkspaceMembers => Set<WorkspaceMember>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);
        builder.Entity<FirstSignUp>().Property(signUp => signUp.Id).ValueGeneratedNever();
        builder.Entity<WorkspaceMember>(member =>
        {
            member.HasKey(m => new { m.WorkspaceId, m.UserId });
            member.HasOne<User>().WithMany().HasForeignKey(m => m.UserId);
        });
    }
}
