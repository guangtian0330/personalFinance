# ADR-0006 — Feature visibility policy

M03-01 implements the [PRD feature manifest](../requirements/PRD.md) in
the pure domain layer, with an additive feature-state schema. Existing
API contracts and data are preserved. The schema follows the existing
design under the user's standing preauthorization (按长期预授权执行,
clauses 1–6).

Workspace preferences express which entries the user wants visible.
The policy evaluates prerequisites transitively. Unavailable dependencies
explain why a feature cannot be enabled. A disabled prerequisite hides
dependents while retaining their preferences, so reenabling it can restore
those entries. The base ledger and budget remain visible by default.
Budget and reporting depend on the ledger as specified by the
[system workflows](../architecture/SYSTEM.md).

The manifest describes workspace-member access. Actual authorization
remains server-side and independent of preference state. Visibility
changes update only the preference value. Preference storage,
recommendation rules and navigation consumers belong to later Steps.
