using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Kontorfish.Api.Common.Database.Migrations;

/// <inheritdoc />
public partial class _20261223191648_TransactionListIndex : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        // The order of an Account's list (Common/Accounts/TransactionList.cs), with the opening transaction last within
        // its day. EF Core can't declare an index on an expression, so it isn't part of the model.
        migrationBuilder.Sql(
            """
            CREATE INDEX "IX_Transactions_List" ON "Transactions"
                ("AccountId", "Date" DESC, ("Type" = 'Opening'), "CreatedAt" DESC, "Id" DESC);
            """);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""DROP INDEX "IX_Transactions_List";""");
    }
}
