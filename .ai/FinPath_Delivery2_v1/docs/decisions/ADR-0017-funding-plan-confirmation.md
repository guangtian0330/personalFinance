# ADR-0017 — Revalidate funding previews before confirmation

Decision under 「Muse 代决，用户 2026-11-29 授权」.

[API](../architecture/API.md) defines a funding-plan confirmation endpoint with
an expected version. [ADR-0016](ADR-0016-funding-preview-scenario-inputs.md)
requires previews to remain read-only. Use a stateless round trip to satisfy
both rules. A client requesting confirmation metadata gets a plan ID and
expected workspace plan revision. During confirmation it submits the original
scenario request and reviewed inputs hash. Existing preview requests have the
same response shape.

The service recomputes the proposal from the authenticated workspace and
compares its inputs hash. A database batch rechecks the workspace snapshot,
appends the accepted decision and its proposal, and verifies the next
workspace plan revision. A changed input or newer acceptance requires a fresh
preview. Repeating a previously accepted plan ID and version returns the
accepted record. Membership authorization is evaluated at the write boundary.

A companion table stores immutable proposal lines as a versioned JSON snapshot
linked to the existing decision trace. This is an additive migration that
keeps prior trace rows and triggers in place. History is read in revision order
within the workspace. Cancellation leaves preview state in the browser. Only
confirmation creates a durable plan, without changing reservations, goals or
the ledger. The flow uses the existing SQLite/D1-compatible persistence and
requires no extra signing credential or preview store.
