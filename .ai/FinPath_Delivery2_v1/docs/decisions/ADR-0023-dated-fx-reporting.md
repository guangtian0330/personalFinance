# ADR-0023 — Dated native-currency valuation for reports

「Muse 代决，用户 2026-11-29 授权」.

[REPORTS](../algorithms/REPORTS.md) permits explicit FX and requires
reproducible rounding and unknown cost-basis disclosure. The
[database design](../architecture/DATABASE.md) specifies dated FX snapshots,
and the [API design](../architecture/API.md) makes net-worth conversion optional.

Store workspace-scoped manual snapshots by ordered pair and exact workspace
date. A positive decimal expresses quote major units per base major unit,
with a source. Snapshots are immutable and the same submission is idempotent.
A different quote or source for the same pair/day conflicts. Select direct
same-day rates only. Missing rates produce an incomplete valuation with no
aggregate. Identity conversion requires no rate. Native responses retain
their established shape when conversion is omitted.

Use exact integer scaling and round the converted native net total for each
currency once, half away from zero. For two complete dates, calculate FX
movement by repricing prior native holdings at current rates and subtracting
their prior valuation. Remaining movement is unexplained and investment
return stays unknown without independent valuation and cost basis. These
rates neither request an external service nor drive transaction execution.
