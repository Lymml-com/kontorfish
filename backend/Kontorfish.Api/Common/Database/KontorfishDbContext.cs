using Kontorfish.Api.Common.Accounts;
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

    public DbSet<Account> Accounts => Set<Account>();

    public DbSet<Transaction> Transactions => Set<Transaction>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);
        builder.Entity<FirstSignUp>().Property(signUp => signUp.Id).ValueGeneratedNever();
        builder.Entity<WorkspaceMember>(member =>
        {
            member.HasKey(m => new { m.WorkspaceId, m.UserId });
            member.HasOne<User>().WithMany().HasForeignKey(m => m.UserId);
        });
        builder.Entity<Account>(account =>
        {
            account.HasOne<Workspace>().WithMany().HasForeignKey(a => a.WorkspaceId);
            account.Property(a => a.Name).HasMaxLength(AccountName.MaxLength);
            account.Property(a => a.Type).HasConversion<string>();
            account.Property(a => a.Currency).HasMaxLength(3);
        });
        builder.Entity<Transaction>(transaction =>
        {
            transaction.Property(t => t.Type).HasConversion<string>();
            transaction.HasIndex(t => t.AccountId);
            transaction.HasIndex(t => t.AccountId, "IX_Transactions_AccountId_Opening")
                .IsUnique()
                .HasFilter($"\"{nameof(Transaction.Type)}\" = '{nameof(TransactionType.Opening)}'");
        });
    }
}
