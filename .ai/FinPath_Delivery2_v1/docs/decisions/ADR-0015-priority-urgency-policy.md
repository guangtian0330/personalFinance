# ADR-0015 — V1 priority weights and funding-pressure thresholds

Accepted by the user on 2026-11-29 for M05-02.

[PRIORITY](../algorithms/PRIORITY.md) specified the weighted MCDA method and
qualitative urgency anchors. Numeric bands, the meaning of imminent and whether
funded goals remain ranked required a product decision.

Use V1 importance, urgency and delay-cost weights of 45%, 35% and 20%.
Weights may be overridden with nonnegative exact decimals that sum to one.
Rank by full-precision score descending, nearest deadline, oldest creation
timestamp, then opaque goal ID. Display the score rounded half up to two decimals.

Projected funding is estimated monthly capacity times the supplied number of
available funding months. Divide by the target minus reserved funds to obtain
coverage. Use integer cross-multiplication in the goal currency. Date differences
use workspace calendar dates supplied by the caller.

| Coverage | Urgency |
| --- | --- |
| At least 120% | 1 |
| 100% to less than 120% | 2 |
| 80% to less than 100% | 3 |
| Less than 80%, more than 30 days left | 4 |
| Less than 80%, 0 to 30 days left inclusive | 5 |

A fully funded goal is excluded from new funding. For the remaining goals,
a passed deadline is overdue. A missing deadline, funding-month estimate or
capacity yields uncertain. These statuses carry an explanation and no score.

The weights and bands are user-confirmed product policy. The cited MCDA manual
supports the method family. This change introduces core calculations and leaves
persisted decisions and public interfaces compatible.
