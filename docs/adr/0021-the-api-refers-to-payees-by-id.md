# 21. The API refers to payees by ID

- Status: accepted
- Date: 2026-12-28
- Amends: [ADR 0018](0018-payees-exist-through-transactions.md) (the API takes and returns names), [ADR 0020](0020-renaming-and-merging-payees.md) (renaming counts as a change to everything that names the payee, and names in the API)

## Context
Transactions and recurring transactions point to payees, but the API sends and returns only the payee's name. Since payees can be renamed, that name can be outdated. So that no form brings an old name back, a rename counts as a change to everything that names the payee, and forms that were open before are rejected although nothing about their transaction has changed ([#136](https://github.com/Lymml-com/kontorfish/issues/136)). An API client that shows a payee can't refer to it either.

## Decision
- **Requests name an existing payee by its ID (`payeeId`) or a typed one by its name (`payeeName`).** Together with `otherAccountId`, at most one of them can be given. More than one is rejected, and without any there is no payee. This applies to transactions and recurring transactions.
- **Responses return the payee's ID and name**, also in lists and suggestions.
- **A name still finds or creates the payee**, and never makes a transfer (ADR 0018).
- **An ID that doesn't exist is rejected as invalid input**, with a code of its own (ADR 0014), and nothing is saved. A payee in another Workspace gets the same answer, so that nobody learns that it exists. The ID of a merged payee doesn't lead to the one that was kept.
- **Renaming changes only the payee.** It no longer counts as a change to what names it, so a form that was open before can be saved, and its transaction then has the new name.
- **Merging stays a change to everything it moves** (ADR 0020), so forms that were open before are still rejected.
- **The old field `payee` in requests goes away at once**, without a transition period.

## Considered options
- **Only IDs**: is the clearest, but a User can type a payee that doesn't exist yet, so the form would have to create it first. It would be unused until the transaction is saved, and payees exist only while something names them.
- **One field that takes either an ID or a name**: keeps the requests small, but a name can look like an ID.
- **Redirect the ID of a merged payee to the kept one**: would save some forms, but Kontorfish would have to remember merged payees forever.
- **Create the payee again if its ID is gone**: the User would undo a merge without noticing.

## Consequences
- A User can save a form whose payee was renamed in the meantime. If the payee is gone, the form says so and keeps what was entered, and the User decides whether to add it again.
- Renaming no longer updates or locks the rows that name the payee.
- A form for a new transaction in which the old name was typed can still create the old payee again after a rename or merge.
- API clients have to change to the new fields.
