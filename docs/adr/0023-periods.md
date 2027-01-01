# 23. Periods follow today until they are shifted

- Status: accepted
- Date: 2027-01-01

## Context
Users want to see what they spent in a period, first for payees ([#153](https://github.com/Lymml-com/kontorfish/issues/153)) and later in other statistics. All of these views should offer the same periods in the same way. Grafana's time range picker is the model: it has rolling and calendar ranges as well as custom ones, and buttons that shift them.

## Decision
- **A User chooses from rolling periods** (such as the last 30 days, including today), **calendar periods** (such as this or the previous month), **all time and a custom one** with a first and a last day.
- **A chosen period follows today; a shifted one is fixed.** A bookmark of "this month" always opens the current month, but one of November 2026 stays there.
- **Shifting moves by a whole period.** A calendar period becomes the calendar period next to it, and any other moves by its own length. All time can't be shifted.
- **Periods choose only what has happened.** Shifting forward stops at the period that contains today, and a User can't enter a day after today. A period in the address can end after today, because shifting forward can lead to one, but one that begins after today is invalid. Upcoming transactions don't depend on the period.
- **Weeks start on Monday.**
- **The period is part of the page's address**, and links between views that have one pass it on. It isn't remembered for the User. Without one, a view shows the last 12 months.
- **The API takes only the first and the last day**, both optional. The web app works them out from the chosen period in the User's time zone. This logic and the control are shared by all domains.

## Considered options
- **Shifting by half a period**, as Grafana does: suits graphs, but the same transaction would count in two neighbouring periods.
- **Only calendar periods**: are easy to name and compare, but nearly empty when they begin.
- **Names such as "last 30 days" in the API**: would spare its clients the calculation, but tie the API to the choices that the web app offers.

## Consequences
- A new choice, such as quarters, needs no change to the API.
- API clients that want "this month" have to calculate its days themselves.
- A period that has been shifted back and forward again no longer follows today.
