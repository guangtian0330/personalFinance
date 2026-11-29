# ADR-0019 — Detached scenario snapshots

「Muse 代决，用户 2026-11-29 授权」.

The [API design](../architecture/API.md) provides authenticated GET and POST
/scenarios. [FORECAST](../algorithms/FORECAST.md) directs scenarios to clone and
overlay the baseline without changing financial records. ADR-0016 established
explicit projection assumptions and server-side workspace facts.

The request provides a complete set of future forecast assumptions, with the
workspace time zone, reporting currency, opening availability and selected goal
read on the server. The income shock reduces one known monthly net-receipt rule by
a positive minor-unit amount up to that receipt. A deadline delay must select a
dated workspace goal and move its scenario deadline strictly later. A simulated
deadline remains separate from the goal and accepted allocations.

An additive scenarios table stores the detached result, assumptions and baseline
hash. Scenario evidence binds algorithm version, forecast inputs and goal
deadline overlay. Repeating equivalent assumptions against the same baseline
returns the existing snapshot. No scenario writes to journal, budget, goal,
reservation or accepted plan tables. The response explicitly labels the snapshot
as hypothetical.

The opening balance includes workspace postings and reservations through the
requested UTC cutoff. Account eligibility and the selected goal use their
currently recorded settings. Because this endpoint takes unlinked scenario
rules, its first projected occurrence must follow the cutoff's local calendar
date. This avoids projecting a same-day receipt already reflected in opening
cash. The recurrence service still supports explicitly linked same-day flows
when posted context is available.
