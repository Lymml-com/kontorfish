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
- **"Automatic" follows the browser, for each Preference separately.** The language is the best match among the browser's languages, otherwise English. Formats follow the browser's language even if there is no translation for it. Pages shown before signing in always work this way. Names of months and days follow the language.
- **Typed amounts are read strictly in the User's number format.** Its thousands separators are accepted; anything that doesn't fit the format is rejected. The form shows an example of the format.
- **English is the source language and the fallback; German is polished the most.** Both are always complete: a missing translation fails CI. The glossary sets the German name of each term, and German text addresses the User as "du".
- **Transloco** translates the web app at runtime. Each domain has its own translation files, loaded with that domain (ADR 0008). The language isn't part of the URL.
- **What Users enter is never translated.** The Workspace created at sign-up has no stored name; until it gets one, the web app calls it "Default" or "Standard".
- **The time zone isn't a Preference.** It stays the device's (ADR 0012).

## Considered options
- **One locale, or language plus region**: fewer settings, but no way to combine formats freely.
- **Free-form format patterns**: more control, but easy to get wrong, and amounts must also be readable in the format.
- **Angular's built-in i18n**: needs a build for each language, and its translations can't be loaded per domain.
- **ngx-translate**: also translates at runtime. It is the alternative if Transloco turns out not to work with server-side rendering, which hasn't been tried yet.
- **Reject `1,234` as ambiguous**, as before: safer, but it also rejects amounts written correctly in the User's format.

## Consequences
- Every change that adds text needs it in both languages.
- With "Automatic", someone whose browser is set to English and who types `1,234` for 1.234 gets 1,234. The example in the form is the only protection.
- Server-side rendering needs the User's Preferences before it renders, so that the server and the browser show the same.
- Right-to-left languages are out of scope. New styles use logical properties, such as `margin-inline-start`, to keep them possible.
