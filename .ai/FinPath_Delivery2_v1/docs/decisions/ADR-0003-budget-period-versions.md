# ADR-0003 — Budget periods and version activation

Accepted by the product owner for M02-02 on 2026-11-28. The original
M02-02 specification required overlap control and left the rule open.

An annual budget and the monthly budgets within that year may be active
at the same time in the same workspace and currency. Only one version may
be active per workspace, currency, period type and period. Activating a
newer version changes the prior active version's lifecycle state to
superseded. Its period, currency, effective timestamp, author, revision
and planned lines remain available unchanged as a snapshot.

Periods are calendar date ranges with an inclusive start and exclusive end.
A month starts on its first day. A year starts on January 1. Financial
queries can translate these dates into instants in the workspace timezone.
A draft revision provides optimistic concurrency for line replacement and
activation. The version number orders drafts and snapshots for one period.
Activation and supersession are atomic, backed by a database constraint
that limits each period to one active version.

The new budget contracts and additive migration implement the budget version
and line shapes in the [database design](../architecture/DATABASE.md), and
support the draft and activation operations in the [API design](../architecture/API.md).
Migration 0003 creates two tables and preserves existing ledger and category
rows and contracts. Rollover calculations and budget actuals are beyond this Step.
