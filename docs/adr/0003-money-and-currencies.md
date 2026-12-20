# 3. Money and currencies

- Status: accepted, amended by [ADR 0013](0013-languages-and-preferences.md)
- Date: 2026-12-18

## Context
The first user only uses euros, but Kontorfish should support other currencies later without changes to the data model or breaking existing data. Floating-point numbers can't represent amounts like 0.10 exactly, and SQLite (a possible later database, ADR 0002) has no exact decimal type.

## Decision
- An amount is always a pair: an **integer in the currency's minor unit** (e.g. cents, stored as `bigint`) and an **ISO 4217 currency code** (`EUR`). An amount is never stored or passed around without its currency.
- The number of minor units comes from the currency, never a hard-coded 100 (JPY has 0 decimal places, KWD has 3).
- Every account has one currency, and its transactions are in that currency.
- Amounts in different currencies are never added together implicitly. Converting needs an explicit exchange rate, and the result records which rate was used.
- Each user has a display currency for totals. EUR is the only supported currency at first and the default everywhere.
- Formatting (decimal separator, symbol position) follows the user's locale and happens only in the UI.

## Consequences
- Adding a currency means adding it to the list of supported currencies, not a migration.
- Reports that cover accounts in several currencies need exchange rates. That has to be designed once a second currency is actually added.
- The UI must convert between minor units and display values, and not do arithmetic with floats.
