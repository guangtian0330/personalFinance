# ADR-0012 — Three active top-level goals

The user confirmed the limit of three top-level Active goals per workspace
on 2026-11-29. Components inherit the parent state and have no separate slot.
Draft, Queued, Paused, Funded, Executing, Completed and Cancelled use no slots.
An excess activation returns `GOAL_ACTIVE_LIMIT` and leaves the goal and
its event history intact.

Migration 0007 checks the limit inside the same SQLite write as the lifecycle
event. The existing expected version remains part of the transition guard.
The documented [goal API](../architecture/API.md) exposes list, create and
transition. The funding workflow owns requests that mark coverage as Funded.

The additive migration and contracts execute under standing preauthorization
(按长期预授权执行, clauses 1–6). Prior routes, migrated rows and account ledger
semantics are preserved. If an earlier local fixture already exceeds the
limit, its rows remain intact and additional activations are blocked until
the count drops below three.
