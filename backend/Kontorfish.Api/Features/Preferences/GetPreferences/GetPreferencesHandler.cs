using Kontorfish.Api.Common.Database;
using Kontorfish.Api.Common.Preferences;
using Microsoft.EntityFrameworkCore;

namespace Kontorfish.Api.Features.Preferences.GetPreferences;

public sealed class GetPreferencesHandler(KontorfishDbContext db)
{
    public async Task<GetPreferencesResponse> HandleAsync(Guid userId, CancellationToken cancellationToken)
    {
        var preferences = await db.UserPreferences.AsNoTracking()
            .SingleOrDefaultAsync(preferences => preferences.UserId == userId, cancellationToken) ?? new UserPreferences();
        return new GetPreferencesResponse(
            preferences.Language,
            preferences.NumberFormat,
            preferences.CurrencyPosition,
            preferences.CurrencyDisplay,
            preferences.DateFormat,
            preferences.TimeZone,
            preferences.FirstDayOfWeek);
    }
}
