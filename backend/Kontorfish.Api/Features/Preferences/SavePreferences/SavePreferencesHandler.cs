using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Errors;
using Kontorfish.Api.Common.Preferences;
using Kontorfish.Api.Common.TimeZones;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Preferences.SavePreferences;

public sealed class SavePreferencesHandler(KontorfishDbContext db)
{
    public async Task<Results<NoContent, InvalidInput>> HandleAsync(Guid userId, SavePreferencesRequest request, CancellationToken cancellationToken)
    {
        if (request.TimeZone != UserPreferences.AutomaticTimeZone
            && !TimeZoneName.TryFind(request.TimeZone, "#/timeZone", out _, out var error))
        {
            return new InvalidInput(error);
        }

        // Adds a row with the defaults unless another request has just done it. EF Core has no statement for that.
        await db.Database.ExecuteSqlAsync(
            $"""INSERT INTO "UserPreferences" ("UserId") VALUES ({userId}) ON CONFLICT DO NOTHING""", cancellationToken);

        var preferences = await db.UserPreferences.SingleAsync(preferences => preferences.UserId == userId, cancellationToken);
        preferences.Language = request.Language;
        preferences.NumberFormat = request.NumberFormat;
        preferences.CurrencyPosition = request.CurrencyPosition;
        preferences.CurrencyDisplay = request.CurrencyDisplay;
        preferences.DateFormat = request.DateFormat;
        preferences.TimeZone = request.TimeZone;
        preferences.FirstDayOfWeek = request.FirstDayOfWeek;
        await db.SaveChangesAsync(cancellationToken);
        return TypedResults.NoContent();
    }
}
