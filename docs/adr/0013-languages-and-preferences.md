# 13. Languages and Preferences

- Status: accepted
- Date: 2026-12-20
- Amends: [ADR 0003](0003-money-and-currencies.md) (what amounts are formatted by)

## Context
All text is English and hard-coded, and amounts follow the browser's language. Users should be able to read Kontorfish in German and to control how numbers, currencies, dates and times look. A locale isn't enough for that: it bundles choices that Users want to make separately. Austria, for example, writes `-€ 1.234,56` where Germany writes `-1.234,56 €`, and English in Germany gets `31/12/2026`, not `31.12.2026`.

## Decision
- **The Preferences belong to the User.** They are stored on the server and apply on every device. A Workspace has no language or formats. They are edited at `/user/preferences` and apply once saved, by reloading the page. `/settings` stays free for the instance's settings.
- **Each Preference is independent and "Automatic" by default:**
  - Language: English or German
  - Numbers: `1.234,56`, `1,234.56`, `1 234,56` or `1'234.56`
  - Currency: before or after the amount, as a symbol or a code
  - Date: `31.12.2026`, `31/12/2026`, `12/31/2026` or `2026-12-31`
  - Time: 24-hour or 12-hour
  - First day of the week: any day
  - Time zone: any IANA time zone
- **"Automatic" follows the browser, for each Preference separately.** The language is the best match among the browser's languages, otherwise English. Formats follow the browser's language even if there is no translation for it. Pages shown before signing in always work this way. Names of months and days follow the language.
- **Typed amounts are read strictly in the User's number format.** Its thousands separators are accepted; anything that doesn't fit the format is rejected. The form shows an example of the format.
- **English is the source language and the fallback; German is polished the most.** Both are always complete: a missing translation fails CI. The glossary sets the German name of each term, and German text addresses the User as "du".
- **Transloco** translates the web app at runtime. Each domain has its own translation files, loaded with that domain (ADR 0008). The language isn't part of the URL.
- **What Users enter is never translated.** The Workspace created at sign-up has no stored name; until it gets one, the web app calls it "Default" or "Standard".
- **The time zone decides which day "today" is and how points in time are displayed.** There is one for both, so that a page never shows a time from one day next to a date from another. No page shows a point in time yet; the first one that does uses this time zone. Dates of transactions are never converted (ADR 0012).
- **For the time zone, "Automatic" is the one the device in use is set to.** The server can't know it from a request, but needs it to render what depends on "today", such as balances, without a number changing while the page loads. So the browser keeps it in a cookie, from the sign-in page on, and the server reads it there. Without the cookie, or if its value isn't a known name, the server uses UTC. If the device's time zone has changed, the browser updates the cookie, and what depends on the time zone follows.
- **A chosen time zone is kept even if a browser doesn't know its name**, and is never replaced by the device's. The API decides which names exist.

## Considered options
- **One locale, or language plus region**: fewer settings, but no way to combine formats freely.
- **Free-form format patterns**: more control, but easy to get wrong, and amounts must also be readable in the format.
- **Angular's built-in i18n**: needs a build for each language, and its translations can't be loaded per domain.
- **ngx-translate**: also translates at runtime. It was the alternative in case Transloco didn't work with server-side rendering, but it does.
- **Always the device's time zone**, as before: needs no setting, but Users can't keep their home time zone while travelling or correct a device that is set up wrongly.
- **Render what depends on the time zone only in the browser**: needs no cookie, but balances would appear late, and never without JavaScript.
- **Store the device's time zone with the User**: a User can use devices in different time zones at the same time.
- **A chosen time zone only for displaying points in time**: an unchanged choice could then never put a transaction on another day than the device's, but two time zones would apply at once, and nobody could tell which one a date comes from.
- **A component library or an own list for choosing the time zone**: looks the same in every browser, but the browser's text field with suggestions can already be searched, works with screen readers and needs no dependency.
- **Reject `1,234` as ambiguous**, as before: safer, but it also rejects amounts written correctly in the User's format.

## Consequences
- Every change that adds text needs it in both languages.
- With "Automatic", someone whose browser is set to English and who types `1,234` for 1.234 gets 1,234. The example in the form is the only protection.
- A time zone left unchanged while travelling can put an opening transaction on another day than the device shows.
- Server-side rendering needs the User's Preferences before it renders, so that the server and the browser show the same.
- The first page in a browser without the cookie is rendered with UTC, and corrects itself once it runs there. The same happens once after the device's time zone has changed.
- Right-to-left languages are out of scope. New styles use logical properties, such as `margin-inline-start`, to keep them possible.
