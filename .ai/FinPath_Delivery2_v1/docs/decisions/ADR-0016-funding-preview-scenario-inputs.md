# ADR-0016 — Funding preview scenario inputs

Accepted by the user on 2026-11-29 for M05-04.

The [API design](../architecture/API.md) already defines funding-plan preview
and optional overrides. The user confirmed that a preview reads goals,
reservations and liquid availability from the authenticated workspace.
Overrides are explicit assumptions for one calculation. They leave stored
records, reservations, goal state and the ledger unchanged.

The versioned request accepts scenario cash flow, optional goal ratings and
protected contributions, and an optional designated remainder goal. The server
calculates safe capacity with M05-03 from scenario receipts, expenses, debt,
commitments and reserve policy. One read-only database statement captures the workspace facts consistently.
Opening availability excludes existing reservations and restricted or archived
accounts. Existing reservations still count toward their goals. A selected currency requires eligible
liquidity and compatible goals. There is no implicit FX conversion. The
current storage provides no complete recurring forecast, so absent required
inputs produce `insufficientData` and empty lines.

The planning date and month identifiers are workspace-local calendar values.
The preview uses consecutive monthly buckets from the planning month through
the requested horizon. For a future deadline, the funding-month estimate
includes the current month and deadline month. Due-today and overdue goals
receive a shortfall reason. Urgency uses the lowest available monthly capacity
as its conservative scenario reference. Explicit optional goal policies
supply missing importance and delay-cost ratings. An undated goal may receive
a protected contribution or explicitly designated remainder.

A preview preserves protected amounts or reports infeasibility, respects the
active goal cap, and funds exact minor-unit needs in priority order. An input
hash binds algorithm version, scenario assumptions and relevant workspace
facts. Confirmation and durable history are later work.

This adds the endpoint from the existing design and leaves existing contracts
compatible. The user-confirmed assumptions and additive API are reviewed in
the same implementation PR.
