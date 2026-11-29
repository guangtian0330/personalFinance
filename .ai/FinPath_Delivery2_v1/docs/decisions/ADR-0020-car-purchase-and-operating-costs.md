# ADR-0020 — Car purchase completion and optional future costs

「Muse 代决，用户 2026-11-29 授权」.

[PRD](../requirements/PRD.md), [UF-08](../requirements/USER-FLOWS.md) and
[DOMAIN](../architecture/DOMAIN.md) distinguish a completed purchase from its
optional future cost budget. Because persisted goals have no car subtype, the
user explicitly identifies the goal in the purchase action.

Recording completion appends the existing funded, executing and completed
transitions as needed in one batch. An active or paused goal needs sufficient
existing same-currency reservations. This action changes lifecycle history only.

The cost preview accepts optional insurance, maintenance, parking and charging
amounts in user-selected expense categories. It adds those amounts to the
selected future monthly period's existing active lines. The user confirms that
month and draft via a separate request. Creating a draft preserves the active
version, accepted plans, reservations and journal. A proposal hash binds the
goal, budget basis and amounts. At confirmation the write rechecks the goal and
budget basis, and repeat acceptance returns the original draft ID. Previewing,
closing or declining creates no budget or recurrence.
