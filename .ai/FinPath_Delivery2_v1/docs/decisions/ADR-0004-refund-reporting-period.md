# ADR-0004 — Refund reporting dates

Accepted by the product owner for M02-03 on 2026-11-28. The original Step
required correct refund date semantics. [REPORTS](../algorithms/REPORTS.md)
gave a same-period example and left cross-period treatment open.

A refund reduces actual expense in the budget period containing the refund
transaction's own occurrence date in the workspace timezone. It leaves the
original period's expense intact. For example, a January expense of 100 and
a February refund of 50 yield actual expense of 100 in January and −50 in
February. This is consistent with the history preservation rule in
[ADR-0003](ADR-0003-budget-period-versions.md).

The [variance endpoint](../architecture/API.md) reads posted expense-side
journal movements in the budget currency. A linked refund or reversal can
resolve the original posting category through its correction chain. A chain
with multiple possible categories does not infer an allocation. A category movement contributes
to the closest budgeted category on its path, once. Period bounds are
inclusive at the start and exclusive at the end. Variance is actual minus
planned and all response amounts are decimal integer strings in minor units.

The endpoint and its response schema are additive. Earlier transactions,
endpoints, and database rows are preserved. No migration is required.
