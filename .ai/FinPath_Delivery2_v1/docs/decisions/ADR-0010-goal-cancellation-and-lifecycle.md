# ADR-0010 — Goal lifecycle and cancellation

The user confirmed on 2026-11-29 that Draft, Queued, Active and Paused
goals can be cancelled. Funded, Executing and Completed goals cannot be
cancelled. Completed and Cancelled are terminal.

The aggregate follows the lifecycle in the [PRD](../requirements/PRD.md).
Active goals may become Funded directly upon reaching the target. Paused
goals can resume to Active and can become Funded. An explicit transition
appends an event carrying the actor, timestamp, reason and next version.
The same transaction projects the event onto the aggregate version.
Components share their parent's state and currency. A composite target
equals the sum of its component targets. Components occupy no active slots.

Under standing preauthorization (按长期预授权执行, clauses 1–6), migration
0005 adds the goal tables from the [database design](../architecture/DATABASE.md)
and the contracts describe the goal payloads in the [API design](../architecture/API.md).
Earlier tables, routes and contracts are preserved. Workspace-scoped write
and event invariants are enforced at persistence. Active quota enforcement
and reservations remain assigned to their own Steps. The funding workflow
will verify target coverage before requesting a Funded transition.
