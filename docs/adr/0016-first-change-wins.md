# 16. The first change wins

- Status: accepted
- Date: 2026-12-27

## Context
Two people, or two tabs, can edit or delete the same transaction at the same time, or one after the other from forms that were opened before either was saved. Until now, the last edit won and replaced the earlier one without anyone noticing. If the earlier one had moved the transaction to another Account, the later one could even fail with "not found" ([#98](https://github.com/Lymml-com/kontorfish/issues/98)).

## Decision
- **The first change wins.** An edit or deletion that is based on an older state is rejected, and nothing is saved. This is the default for everything that Users can edit or delete; an exception needs a reason in an ADR.
- **Transactions are the first to follow it.** Reading one returns its `version`, and editing or deleting it has to send that version along. If the transaction has changed since, the API answers 409. If it has been deleted, it answers 404 as before.
- **Every change counts**, also one that a recurring transaction makes to those it has created, and saving without changing anything.
- **The version of a transaction is PostgreSQL's `xmin`**, which the database changes with every update of the row. Clients only send it back and don't interpret it.
- The web app says that the transaction has changed and keeps what was entered. It doesn't merge changes.

## Considered options
- **The last change wins**: needs no version, but silently loses the earlier change.
- **Only reject requests that overlap in the database**: needs no version in the API, but a form that was opened long ago would still overwrite newer changes.
- **A version column of our own**: doesn't depend on PostgreSQL, but every statement that changes a transaction has to remember to increase it.
- **`ETag` and `If-Match`**: the HTTP standard for this, but the version would be missing from the generated client's types (ADR 0007).

## Consequences
- API clients have to read a transaction before they edit or delete it.
- Trying again after an edit that was saved but whose answer got lost is rejected too.
- Restoring a database backup changes the versions, so a form that was open before has to be opened again.
- Accounts, starting balances and recurring transactions don't follow the rule yet; for them, the last change still wins until [#102](https://github.com/Lymml-com/kontorfish/issues/102) is done.
