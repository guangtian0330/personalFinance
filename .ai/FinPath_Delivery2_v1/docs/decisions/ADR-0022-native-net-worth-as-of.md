# ADR-0022 — Workspace-local native net-worth snapshots

「Muse 代决，用户 2026-11-29 授权」.

[REPORTS](../algorithms/REPORTS.md) defines net worth as assets less
liabilities with no implicit FX, while the [API](../architecture/API.md)
specifies a report with an as-of date. ADR-0018 uses workspace-local dates.

The selected date includes all posted journal movements through the end
of that workspace calendar day. Historical snapshots are recomputed by a
single scoped read. Both original and reversal postings contribute according
to their own dates. The report includes archived account balances and signed
balances without clamping. Assets, liabilities, net worth and cumulative
recognized expense remain separately labelled by native currency. Principal
reductions are liability movements. Only postings on expense accounts
enter recognized expense totals.

The endpoint is read-only and the UI shows these snapshots as a preview
within the existing onboarding area. Existing contracts and stored
balances are preserved. Dated FX valuation belongs to M07-02.
