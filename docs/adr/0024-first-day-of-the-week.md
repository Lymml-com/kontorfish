# 24. The first day of the week has no "Automatic"

- Status: accepted
- Date: 2027-01-02
- Amends: [ADR 0013](0013-languages-and-preferences.md) (not every Preference is "Automatic" by default), [ADR 0023](0023-periods.md) (weeks no longer always start on Monday)

## Context
Weeks start on Monday for everyone (ADR 0023). Users who think of a week as starting on Sunday or Saturday see sums for the wrong days ([#168](https://github.com/Lymml-com/kontorfish/issues/168)). ADR 0013 lists the first day of the week among the Preferences, which are all "Automatic" by default, but it was never built. "Automatic" would take it from the browser's language, which often says little about it: a browser set to American English is common in countries where weeks start on Monday.

## Decision
- **The first day of the week is a Preference without "Automatic".** A User chooses any of the seven days.
- **It is Monday by default**: for new Users, for existing ones until they choose another day, and on pages shown before signing in.
- **It is never derived** from the browser, the language or another Preference.
- **Only periods that are weeks depend on it**, such as this or the previous week. All other periods stay as they are.
- **The web app works out the weeks.** The API stores the choice, but still takes only the first and the last day of a period.
- **A shifted week in the address is valid only if it starts on the User's first day of the week.** Otherwise it is treated like any other invalid period, and the view shows the default one.

## Considered options
- **"Automatic" by default, like the other Preferences**: consistent, but weeks would change for existing Users who never asked for it, and a wrong guess shows only in sums that look plausible.
- **Only Monday, Sunday and Saturday**: covers the usual calendars, but leaves out Users whose own week starts on another day, and offering all seven costs nothing more.
- **Keep showing a shifted week that starts on another day**: old bookmarks would keep working, but the view would call days a week that aren't one for this User.

## Consequences
- Nothing changes for a User until they choose another day. Those whose week doesn't start on Monday have to set it once.
- After changing it, bookmarks of shifted weeks open the default period. So do links to shifted weeks from someone whose week starts on another day. A bookmark of "this week" keeps working.
- Date pickers don't follow it: the browser draws them and decides how their weeks start.
- Adding a Preference without "Automatic" differs from the usual steps; [`web/CLAUDE.md`](../../web/CLAUDE.md#adding-a-preference) describes how.
