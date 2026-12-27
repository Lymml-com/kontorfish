using Kontorfish.Api.Common.Accounts;
using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Kontorfish.Api.Common.Workspaces;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Kontorfish.Api.Features.Accounts.CreateAccount;

public sealed class CreateAccountHandler(KontorfishDbContext db, TimeProvider time)
{
    public async Task<Results<Created<CreateAccountResponse>, InvalidInput, NotFound>> HandleAsync(
        Guid userId, Guid? workspaceId, CreateAccountRequest request, CancellationToken cancellationToken)
    {
        // Before the input, so that nobody learns from an error that the Workspace exists.
        if (await db.FindWorkspaceAsync(userId, workspaceId, cancellationToken) is not { } foundWorkspaceId)
        {
            return TypedResults.NotFound();
        }

        var errors = new List<InputError>();
        if (!AccountName.TryParse(request.Name, out var name, out var nameError))
        {
            errors.Add(nameError);
        }
        else if (await db.IsAccountNameTakenAsync(foundWorkspaceId, name, cancellationToken))
        {
            errors.Add(AccountName.Taken);
        }

        if (!Currencies.Supported.Contains(request.Currency))
        {
            errors.Add(new InputError(
                "#/currency",
                "currency.unsupported",
                new Dictionary<string, object> { ["supported"] = Currencies.Supported },
                $"The currency has to be one of these: {string.Join(", ", Currencies.Supported)}."));
        }

        Transaction? opening = null;
        if (request.StartingBalance is { Amount: not 0 } startingBalance
            && !startingBalance.TryCreateOpening(time.GetUtcNow(), request.Currency, out opening, out var startingBalanceErrors))
        {
            errors.AddRange(startingBalanceErrors);
        }

        if (errors.Count > 0)
        {
            return new InvalidInput(errors);
        }

        var account = new Account { WorkspaceId = foundWorkspaceId, Name = name!, Type = request.Type, Currency = request.Currency };
        if (opening is not null)
        {
            account.Transactions.Add(opening);
        }

        db.Accounts.Add(account);
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (AccountName.IsNameTakenViolation(exception.InnerException as PostgresException))
        {
            return new InvalidInput(AccountName.Taken);
        }

        return TypedResults.Created((string?)null, new CreateAccountResponse(account.Id));
    }
}
