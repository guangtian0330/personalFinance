# ADR-0018 — Recurring forecast calendar and confidence

「Muse 代决，用户 2026-11-29 授权」.

[FORECAST](../algorithms/FORECAST.md) specifies future-only recurring flows,
workspace month boundaries, confidence, explicit net receipts and unchanged
journal data. ADR-0015 uses workspace calendar dates. The M05-03 forecast
already clamps an annual February 29 obligation to the last day of February.

Keep the original day anchor and clamp each occurrence to its actual month.
Cadences are one, three or twelve months, with one-offs evaluated once. The
local start and optional stop dates are inclusive. The forecast starts on
the local calendar date of the supplied UTC instant. A posted entry appears
separately as posted context and is already reflected in opening liquidity.
An explicitly linked posted occurrence suppresses the forecast occurrence for
the same rule, date, entry kind and currency.

Verified and estimated amounts carry their distinct evidence labels.
Uncertain values make the relevant projected total incomplete and block a
safe contribution estimate. A complete rule list with no occurrence in an
input category represents zero for that category. Net receipts exclude
withheld payroll deductions from outlays. Projections use M05-03 capacity
and do not write journal entries.

The server-side projection service adds the algorithm version and a canonical
SHA-256 hash over the inputs. Money is encoded as decimal minor-unit strings.
The core itself remains independent of server crypto and storage.
