# 16. The first change wins

- Status: accepted
- Date: 2026-12-27

## Context
Two people, or two tabs, can edit or delete the same thing, such as a transaction, at the same time, or one after the other from forms that were opened before either was saved. Until now, the last edit won and replaced the earlier one without anyone noticing. If the earlier one had moved the transaction to another Account, the later one could even fail with "not found" ([#98](https://github.com/Lymml-com/kontorfish/issues/98)).

## Decision
- **The first change wins.** An edit or deletion that is based on an older state is rejected, and nothing is saved. This is the default for everything that Users can edit or delete; an exception needs a reason in an ADR.
- **It applies to Accounts, transactions, starting balances and recurring transactions.** Reading one returns its `version`, and editing or deleting it has to send that version along. If it has changed since, the API answers 409 before it checks the input. If it has been deleted, it answers 404 as before.
- **Every change counts**, also saving without changing anything and what happens without a User: a recurring transaction changes when it was due and moves on to its next date, and those it has created can change when a User edits or deletes it. What happens in an Account, such as a new transaction, doesn't change the Account itself.
- **The version is PostgreSQL's `xmin`**, which the database changes with every update of the row. Clients only send it back and don't interpret it.
- The web app says that the data has changed and keeps what was entered. It doesn't merge changes.

## Considered options
- **The last change wins**: needs no version, but silently loses the earlier change.
- **Only reject requests that overlap in the database**: needs no version in the API, but a form that was opened long ago would still overwrite newer changes.
- **A version column of our own**: doesn't depend on PostgreSQL, but every statement that changes a row has to remember to increase it.
- **`ETag` and `If-Match`**: the HTTP standard for this, but the version would be missing from the generated client's types (ADR 0007).

## Consequences
- API clients have to read something before they edit or delete it.
- Trying again after an edit that was saved but whose answer got lost is rejected too.
- Restoring a database backup changes the versions, so a form that was open before has to be opened again.
- If a recurring transaction was due while its form was open, the User has to open the form again, even if nobody else has changed anything.
