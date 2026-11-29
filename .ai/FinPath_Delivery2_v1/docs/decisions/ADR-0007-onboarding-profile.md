# ADR-0007 — Optional onboarding profile

M03-02 implements the three optional answers in [UF-01](../requirements/USER-FLOWS.md).
Under standing preauthorization (按长期预授权执行, clauses 1–6), the
[specified preferences and onboarding API](../architecture/API.md) exposes
the saved survey state. Migration 0004 adds a profile keyed by workspace and
actor. An active workspace membership is required for reads and writes.
Existing tables, routes and record semantics are preserved.

Submitted or skipped screens persist the next step, completion flag and
selected enumerated answers. Earlier answers can be edited. The completion
request can omit every answer. A conditional revision prevents stale
browser sessions from overwriting a newer submission. The survey collects
no free text and writes only the profile. Feature visibility and access
remain independent of answers. The response includes an empty recommendation
list until the recommendation Step.

Home displays the saved question when an authenticated profile has not
completed onboarding. The user can return to the ledger at any time. A
completed profile exposes an entry for editing its answers.
