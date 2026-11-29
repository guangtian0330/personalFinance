# ADR-0013 — Local goal management and funding preview

M04-05 implements [UF-05 and UF-06](../requirements/USER-FLOWS.md) using
the existing goal lifecycle and the documented
[allocation preview endpoint](../architecture/API.md). The endpoint addition
follows standing preauthorization (按长期预授权执行, clauses 1–6).
Requested currency comes from the goal. The preview explains source
eligibility, matching currency, active state and currently available
funds from the ledger and reservations. It performs no writes.

The local management preview is discoverable from More. The existing
coming-soon catalog entry and unavailable module routes are retained
while the broader goal module is under development. Users can start
with a car or wedding form preset, see the goal's deadline and components
and explicitly confirm activation or cancellation. The database remains
responsible for the three-goal limit and optimistic lifecycle versions.
