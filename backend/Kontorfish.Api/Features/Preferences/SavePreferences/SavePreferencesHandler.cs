using Kontorfish.Api.Common.Database;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Preferences.SavePreferences;

public sealed class SavePreferencesHandler(KontorfishDbContext db)
{
    public async Task<NoContent> HandleAsync(Guid userId, SavePreferencesRequest request, CancellationToken cancellationToken)
    {
        // Adds a row with the defaults unless another request has just done it. EF Core has no statement for that.
        await db.Database.ExecuteSqlAsync(
            $"""INSERT INTO "UserPreferences" ("UserId") VALUES ({userId}) ON CONFLICT DO NOTHING""", cancellationToken);

        var preferences = await db.UserPreferences.SingleAsync(preferences => preferences.UserId == userId, cancellationToken);
        preferences.Language = request.Language;
        preferences.NumberFormat = request.NumberFormat;
        preferences.CurrencyPosition = request.CurrencyPosition;
        preferences.CurrencyDisplay = request.CurrencyDisplay;
        await db.SaveChangesAsync(cancellationToken);
        return TypedResults.NoContent();
    }
}
