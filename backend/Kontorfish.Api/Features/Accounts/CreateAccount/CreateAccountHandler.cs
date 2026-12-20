using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Workspaces;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Kontorfish.Api.Features.Accounts.CreateAccount;

public sealed class CreateAccountHandler(KontorfishDbContext db, TimeProvider time)
{
    public async Task<Results<Created<CreateAccountResponse>, ValidationProblem, NotFound>> HandleAsync(
        Guid userId, Guid? workspaceId, CreateAccountRequest request, CancellationToken cancellationToken)
    {
        var errors = new Dictionary<string, string[]>();
        if (!AccountName.TryParse(request.Name, out var name, out var nameError))
        {
            errors["name"] = [nameError];
        }

        if (!Currencies.Supported.Contains(request.Currency))
        {
            errors["currency"] = [$"Choose one of these currencies: {string.Join(", ", Currencies.Supported)}."];
        }

        var startingBalance = request.StartingBalance is { Amount: not 0 } ? request.StartingBalance : null;
        if (startingBalance?.FindError(time.GetUtcNow()) is { } startingBalanceError)
        {
            errors["startingBalance"] = [startingBalanceError];
        }

        if (errors.Count > 0)
        {
            return TypedResults.ValidationProblem(errors);
        }

        if (await db.FindWorkspaceAsync(userId, workspaceId, cancellationToken) is not { } workspace)
        {
            return TypedResults.NotFound();
        }

        var account = new Account { WorkspaceId = workspace, Name = name!, Type = request.Type, Currency = request.Currency };
        if (startingBalance is not null)
        {
            account.Transactions.Add(new Transaction
            {
                Type = TransactionType.Opening,
                Date = startingBalance.Date,
                Amount = startingBalance.Amount,
                Currency = account.Currency,
            });
        }

        db.Accounts.Add(account);
        await db.SaveChangesAsync(cancellationToken);
        return TypedResults.Created((string?)null, new CreateAccountResponse(account.Id));
    }
}
