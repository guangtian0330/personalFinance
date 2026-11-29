# ADR-0009 — Dashboard feature preferences

M03-04 follows [UF-01](../requirements/USER-FLOWS.md) and the
[documented preferences API](../architecture/API.md). The Step lists Web/UI
paths. Persisted feature selection uses the existing member profile store and
the documented preferences PUT, limited to the feature selection field for
this Step. The user's standing preauthorization (按长期预授权执行,
clauses 1–6) covers the additive API and storage fields.

The default GET response retains its existing fields. An explicit
`includeFeatures=true` adds catalog states and recommendations. The
update uses the same profile revision guard as onboarding. An update
preserves survey progress, declined recommendations and financial data.
Disabling a prerequisite hides its dependents and retains their selection.
Server authorization remains independent of feature visibility.

Home shows a native-currency account summary for the enabled ledger and
a budget entry for an enabled Budget module. A goal-focused profile can
see a coming-soon goal preview. The More catalog exposes disabled and
upcoming modules. The budget navigation opens the existing budget panel.
