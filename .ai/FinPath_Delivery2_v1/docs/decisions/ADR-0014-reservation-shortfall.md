# ADR-0014 — Reject withdrawals that would consume reserved funds

The user confirmed on 2026-11-29 that a withdrawal or reversal which
would lower a source account's balance below its existing reservation
total must be rejected atomically. After the user explicitly releases
enough reserved funds, the same operation can be retried.

Migration 0008 checks the completed journal's net effect per affected
asset account and currency in the same write batch. A rejection rolls back
the transaction, all postings and the idempotency key. An account with zero
outstanding reservations follows its existing ledger rules. Reserving and
releasing money leave the ledger balance and net worth intact.

The existing transaction API returns a typed 409 RESERVATION_SHORTFALL
for this conflict. The additive migration and error contract follow the
existing [reservation invariants](../architecture/DOMAIN.md) under standing
preauthorization (按长期预授权执行, clauses 1–6). Earlier records are preserved.
