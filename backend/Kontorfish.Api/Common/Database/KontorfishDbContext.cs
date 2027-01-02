using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Authentication;
using Kontorfish.Api.Common.Preferences;
using Kontorfish.Api.Common.RecurringTransactions;
using Kontorfish.Api.Common.Workspaces;
using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Common.Database;

public sealed class KontorfishDbContext(DbContextOptions<KontorfishDbContext> options)
    : IdentityUserContext<User, Guid>(options), IDataProtectionKeyContext
{
    public DbSet<DataProtectionKey> DataProtectionKeys => Set<DataProtectionKey>();

    /// <summary>The unique index that allows an Account only one opening transaction.</summary>
    public const string OneOpeningTransactionIndex = "IX_Transactions_AccountId_Opening";

    /// <summary>
    /// The unique index that allows a name only once in a Workspace, as <see cref="SameName"/> compares it. EF Core can't
    /// declare an index on an expression, so it is only in the migration <c>UniqueAccountNames</c>.
    /// </summary>
    public const string UniqueAccountNameIndex = "IX_Accounts_WorkspaceId_Name";

    public DbSet<FirstSignUp> FirstSignUps => Set<FirstSignUp>();

    public DbSet<UserPreferences> UserPreferences => Set<UserPreferences>();

    public DbSet<Workspace> Workspaces => Set<Workspace>();

    public DbSet<WorkspaceMember> WorkspaceMembers => Set<WorkspaceMember>();

    public DbSet<Account> Accounts => Set<Account>();

    public DbSet<Transaction> Transactions => Set<Transaction>();

    public DbSet<Payee> Payees => Set<Payee>();

    public DbSet<RecurringTransaction> RecurringTransactions => Set<RecurringTransaction>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);
        SameName.AddTo(builder);
        builder.Entity<FirstSignUp>().Property(signUp => signUp.Id).ValueGeneratedNever();
        builder.Entity<UserPreferences>(preferences =>
        {
            preferences.HasKey(p => p.UserId);
            preferences.HasOne<User>().WithOne().HasForeignKey<UserPreferences>(p => p.UserId);
            // The defaults are needed for the row that SavePreferences adds, and for existing rows when a Preference is added.
            preferences.Property(p => p.Language).HasConversion<string>().HasDefaultValue(LanguagePreference.Automatic);
            preferences.Property(p => p.NumberFormat).HasConversion<string>().HasDefaultValue(NumberFormatPreference.Automatic);
            preferences.Property(p => p.CurrencyPosition).HasConversion<string>().HasDefaultValue(CurrencyPositionPreference.Automatic);
            preferences.Property(p => p.CurrencyDisplay).HasConversion<string>().HasDefaultValue(CurrencyDisplayPreference.Automatic);
            preferences.Property(p => p.DateFormat).HasConversion<string>().HasDefaultValue(DateFormatPreference.Automatic);
            preferences.Property(p => p.FirstDayOfWeek).HasConversion<string>().HasDefaultValue(FirstDayOfWeekPreference.Monday);
            preferences.Property(p => p.TimeZone).HasDefaultValue(Preferences.UserPreferences.AutomaticTimeZone);
        });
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
            account.Property(a => a.Version).IsRowVersion();
            // The currency is part of the key, so that a transaction can't be in another one than its Account (ADR 0003).
            account.HasMany(a => a.Transactions).WithOne()
                .HasForeignKey(t => new { t.AccountId, t.Currency })
                .HasPrincipalKey(a => new { a.Id, a.Currency });
        });
        builder.Entity<Payee>(payee =>
        {
            // Its unique index on the name is only in the migration Payees, like that of the Accounts.
            payee.HasOne<Workspace>().WithMany().HasForeignKey(p => p.WorkspaceId);
            payee.Property(p => p.Name).HasMaxLength(TransactionInput.MaxPayeeLength);
            payee.Property(p => p.Version).IsRowVersion();
            payee.ToTable(table => table.HasCheckConstraint(
                "CK_Payees_Name", $"\"{nameof(Payee.Name)}\" <> '' AND \"{nameof(Payee.Name)}\" = btrim(\"{nameof(Payee.Name)}\")"));
        });
        builder.Entity<Transaction>(transaction =>
        {
            transaction.Property(t => t.Type).HasConversion<string>();
            transaction.Property(t => t.Version).IsRowVersion();
            transaction.Property(t => t.Currency).HasMaxLength(3);
            transaction.Property(t => t.Title).HasMaxLength(TransactionInput.MaxTitleLength);
            transaction.Property(t => t.Description).HasMaxLength(TransactionInput.MaxDescriptionLength);
            transaction.ToTable(table => table.HasCheckConstraint(
                "CK_Transactions_Transfer",
                $"\"{nameof(Transaction.OtherSideId)}\" IS NULL OR (\"{nameof(Transaction.OtherSideId)}\" <> \"{nameof(Transaction.Id)}\""
                    + $" AND \"{nameof(Transaction.Type)}\" = '{nameof(TransactionType.Ordinary)}' AND \"{nameof(Transaction.PayeeId)}\" IS NULL)"));
            // Both foreign keys contain the payee's Workspace, so that it is also the Account's.
            transaction.HasOne(t => t.Payee).WithMany()
                .HasForeignKey(t => new { t.PayeeId, t.PayeeWorkspaceId })
                .HasPrincipalKey(p => new { p.Id, p.WorkspaceId })
                .OnDelete(DeleteBehavior.Restrict);
            transaction.HasOne<Account>().WithMany()
                .HasForeignKey(t => new { t.AccountId, t.PayeeWorkspaceId })
                .HasPrincipalKey(a => new { a.Id, a.WorkspaceId })
                .OnDelete(DeleteBehavior.Restrict);
            // PostgreSQL doesn't check a foreign key if one of its columns is null.
            transaction.ToTable(table => table.HasCheckConstraint(
                "CK_Transactions_Payee",
                $"(\"{nameof(Transaction.PayeeId)}\" IS NULL) = (\"{nameof(Transaction.PayeeWorkspaceId)}\" IS NULL)"));
            transaction.HasIndex(t => t.AccountId, OneOpeningTransactionIndex)
                .IsUnique()
                .HasFilter($"\"{nameof(Transaction.Type)}\" = '{nameof(TransactionType.Opening)}'");
            transaction.HasOne<RecurringTransaction>().WithMany()
                .HasForeignKey(t => t.RecurringTransactionId)
                .OnDelete(DeleteBehavior.SetNull);
        });
        builder.Entity<RecurringTransaction>(recurring =>
        {
            // As for transactions, so that those it creates can be in the Account.
            recurring.HasOne<Account>().WithMany()
                .HasForeignKey(r => new { r.AccountId, r.Currency })
                .HasPrincipalKey(a => new { a.Id, a.Currency });
            recurring.Property(r => r.Currency).HasMaxLength(3);
            recurring.Property(r => r.Version).IsRowVersion();
            recurring.Property(r => r.Title).HasMaxLength(TransactionInput.MaxTitleLength);
            recurring.Property(r => r.Description).HasMaxLength(TransactionInput.MaxDescriptionLength);
            recurring.Property(r => r.IntervalUnit).HasConversion<string>();
            // As for transactions, so that the payee is in the Account's Workspace.
            recurring.HasOne(r => r.Payee).WithMany()
                .HasForeignKey(r => new { r.PayeeId, r.PayeeWorkspaceId })
                .HasPrincipalKey(p => new { p.Id, p.WorkspaceId })
                .OnDelete(DeleteBehavior.Restrict);
            recurring.HasOne<Account>().WithMany()
                .HasForeignKey(r => new { r.AccountId, r.PayeeWorkspaceId })
                .HasPrincipalKey(a => new { a.Id, a.WorkspaceId })
                .OnDelete(DeleteBehavior.Restrict);
            recurring.ToTable(table => table.HasCheckConstraint(
                "CK_RecurringTransactions_Payee",
                $"(\"{nameof(RecurringTransaction.PayeeId)}\" IS NULL) = (\"{nameof(RecurringTransaction.PayeeWorkspaceId)}\" IS NULL)"));
            // The other Account has the same currency and, like the payee, the same Workspace.
            recurring.HasOne<Account>().WithMany()
                .HasForeignKey(r => new { r.OtherAccountId, r.Currency })
                .HasPrincipalKey(a => new { a.Id, a.Currency })
                .OnDelete(DeleteBehavior.Restrict);
            recurring.HasOne<Account>().WithMany()
                .HasForeignKey(r => new { r.OtherAccountId, r.OtherAccountWorkspaceId })
                .HasPrincipalKey(a => new { a.Id, a.WorkspaceId })
                .OnDelete(DeleteBehavior.Restrict);
            recurring.HasOne<Account>().WithMany()
                .HasForeignKey(r => new { r.AccountId, r.OtherAccountWorkspaceId })
                .HasPrincipalKey(a => new { a.Id, a.WorkspaceId })
                .OnDelete(DeleteBehavior.Restrict);
            recurring.ToTable(table => table.HasCheckConstraint(
                "CK_RecurringTransactions_OtherAccount",
                $"(\"{nameof(RecurringTransaction.OtherAccountId)}\" IS NULL) = (\"{nameof(RecurringTransaction.OtherAccountWorkspaceId)}\" IS NULL)"
                    + $" AND (\"{nameof(RecurringTransaction.OtherAccountId)}\" IS NULL"
                    + $" OR (\"{nameof(RecurringTransaction.OtherAccountId)}\" <> \"{nameof(RecurringTransaction.AccountId)}\""
                    + $" AND \"{nameof(RecurringTransaction.PayeeId)}\" IS NULL))"));
        });
    }
}
