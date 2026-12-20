using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Workspaces;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Accounts.EditAccount;

public sealed class EditAccountHandler(KontorfishDbContext db)
{
    public async Task<Results<NoContent, ValidationProblem, NotFound>> HandleAsync(
        Guid userId, Guid accountId, EditAccountRequest request, CancellationToken cancellationToken)
    {
        if (!AccountName.TryParse(request.Name, out var name, out var nameError))
        {
            return TypedResults.ValidationProblem(new Dictionary<string, string[]> { ["name"] = [nameError] });
        }

        var workspaces = db.WorkspacesOf(userId);
        var account = await db.Accounts.SingleOrDefaultAsync(
            account => account.Id == accountId && workspaces.Any(workspace => workspace.Id == account.WorkspaceId),
            cancellationToken);
        if (account is null)
        {
            return TypedResults.NotFound();
        }

        account.Name = name;
        account.Type = request.Type;
        await db.SaveChangesAsync(cancellationToken);
        return TypedResults.NoContent();
    }
}
