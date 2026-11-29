# ADR-0011 — Virtual reservation events

M04-03 implements the [virtual reservation model](../architecture/DOMAIN.md)
and additive [allocation event table](../architecture/DATABASE.md)
under standing preauthorization (按长期预授权执行, clauses 1–6).

Only active goals receive new earmarks from an unarchived liquid asset account
in the same workspace and currency. A release unwinds an existing earmark.
A confirmed reassignment releases and reserves in one batch against the same
source account, with a shared event group. Each write checks active owner or
editor membership and exact available ledger funds at commit time. The
reservation history is append-only and replay uses the existing event group.

No reservation writes a journal posting. Existing balances and net worth
remain unchanged. Migration 0006 adds the event table and preserves prior
data and public contracts.
