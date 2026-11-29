# ADR-0005 — Budget UI API alignment

Approved for M02-04 on 2026-11-28 under the user's standing authorization
(按长期预授权执行, clauses 1–6).

The Step lists Web and UI paths but requires persisted budget creation
and traceable variance. The Web connects to the existing repository
through [the specified budget endpoints](../architecture/API.md).
The list is scoped to the authenticated workspace. Creation writes a draft.
Activation uses the draft revision as the expected version and supersedes
an active version according to [ADR-0003](ADR-0003-budget-period-versions.md).
The UI reads the latest period version before applying a category edit.
Activation can use the API design's conditional version header,
`If-Match`, to ensure the version used as the base is still active.
The value is the quoted active version number, or `"0"` when the period
has no active version. A stale condition returns a conflict.

The existing variance route keeps its current response unless the caller
requests `includeTransactions=true`. That form adds `transactionIds` to
each line. The IDs identify the exact journal transactions attributed to
that line, including classified refund and reversal movements. Expanding a
line in the UI shows the matching ledger records. The dates and sums follow
[ADR-0004](ADR-0004-refund-reporting-period.md).

The existing expense-entry contract already accepts optional classification.
Opening the budget workspace loads the classifications for the expense form.
The existing form omits the field for unclassified expenses. The implementation uses the existing tables and migrations.
