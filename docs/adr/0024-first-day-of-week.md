# 24. The first day of the week has no "Automatic" and defaults to Monday

- Status: accepted
- Date: 2027-01-01
- Amends: [ADR 0013](0013-languages-and-preferences.md) (the first day of the week is not "Automatic" by default) and [ADR 0023](0023-periods.md) (weeks no longer always start on Monday)

## Context
ADR 0013 lists the first day of the week among the Preferences, as "any day", and makes every Preference independent and "Automatic" by default. ADR 0023 then states that weeks start on Monday, because nothing implemented the Preference and the period calculation hard-coded Monday. In some countries weeks start on Sunday or Saturday, so a User there sees sums for days they do not think of as one week. An "Automatic" first day of the week would have to be derived from the browser or the Language Preference, which would make this Preference depend on another one and let it change when the language changes.

## Decision
- **The first day of the week is a Preference of the User**, stored on the server and edited alongside the other Preferences. It applies to that User only and never changes what other members of a Workspace see.
- **There is no "Automatic" value, and the default is Monday.** The Preference is a seven-value enum with Monday first, so Monday is the zero value: new Users, existing Users with no saved value, and pages shown before signing in all get Monday, preserving today's behaviour until a User chooses otherwise.
- **The choice is any of the seven weekdays**, independent of the language, number, currency, date, time and time zone Preferences. It is never derived from the browser, the browser's language or the Language Preference.
- **The web app has a single `FIRST_DAY_OF_WEEK` token that reads the User's choice directly.** There is no "Automatic" token and no automatic fallback to resolve: `loadPreferences` resolves the token on every page, so the server hands the resolved value to the browser. Week Periods are worked out in the web app from it; the API still receives only `from` and `to` days, and no other Period is affected.
- **The Preferences form offers all seven weekdays and no "Automatic" option**, showing Monday when nothing has been saved.
- **The canonical term is "first day of the week"**; "week start" is not used.

## Considered options
- **"Automatic", derived from the browser or the Language Preference**: would follow the usual Preference pattern, but would tie the first day of the week to another Preference and let a language change move the start of a week.
- **Only Monday, Sunday and Saturday**: covers most countries, but a User whose week starts on another day would still be wrong.
- **Keep Monday only**: simplest, but leaves Users in countries with another first day with sums that don't match how they think of a week.

## Consequences
- A migration adds the `FirstDayOfWeek` column to `UserPreferences` with a default of `"Monday"`, so existing rows are backfilled to Monday. The column is stored as a string, so the enum's zero value plays no part in the default.
- Changing the first day of the week invalidates previously valid fixed week URLs under the old start day; they fall back to the default Period through the existing invalid-URL path, with no special handling.
- Date pickers are unchanged: native date inputs are browser-rendered and cannot follow the first day of the week.
- ADR 0013 and ADR 0023 stay untouched as the historical record; this ADR supersedes their implications for the first day of the week.
