# ADR-0008 — Recommendations from declared needs

M03-03 implements [FR-ONB-003](../requirements/FEATURE-CATALOG.md) and the
[PRD feature manifest](../requirements/PRD.md). Completing onboarding
can recommend the module corresponding to each explicit priority.
Rules have stable IDs and return a module ID and readable reason. The
caller can request rule IDs with `includeRuleIds: true`.
A coming-soon suggestion describes the module's future capability. Household scope and optional goal are excluded from
the rule inputs. Empty priorities yield an empty result.

An optional `declinedFeatureIds` field on the already specified onboarding
request records declined suggestions in the user's profile. Declines
remain effective on later submissions without that field. Declines stay in
storage. Both default response shapes retain the existing field set. The
stored schema also accepts profiles with no decline data. There is no schema migration. No response
automatically changes feature preferences, authorization or financial data.

The additive contract alignment is executed under standing
preauthorization (按长期预授权执行, clauses 1–6).
