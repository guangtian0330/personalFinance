# ADR-0025 — Versioned financial backup and restore preflight

「Muse 代决，用户 2026-11-29 授权」. The [API](../architecture/API.md)
defines authenticated versioned JSON export and validation before privileged
restore. [UF-10](../requirements/USER-FLOWS.md) calls for a versioned backup
and reconciliation. The [security design](../architecture/SECURITY.md)
requires constrained backup access and safe CSV text.

The V1 financial snapshot includes account and category definitions, journal
postings, budget versions, goal components and lifecycle events, and reserve
and release events. Source workspace and opaque internal attribution IDs
preserve provenance. The export is an explicit allowlist. It excludes login
records, email addresses, provider subjects, sessions, credentials, and raw
idempotency keys. Int64 monetary values are serialized as decimal strings.
The SQLite adapter reads the source tables in one snapshot.

The private JSON and journal CSV downloads and the validation endpoint require
an active workspace owner. Responses use the existing no-store policy. CSV
quotes every field and protects formula-leading text from spreadsheet
interpretation. JSON retains literal text.

Restore validation rejects unknown versions, unknown fields, data with another
workspace ID, duplicate keys within the archive, inconsistent relationships,
unbalanced currency totals, and invalid monetary ranges. The report includes
counts, a digest, and whether the authorized target has financial data.
Validation performs no writes on an empty or populated target. The API keeps
privileged restore separate from preflight and exposes no overwrite action.
The synthetic round-trip and independent recovery workflows are tracked in
M07-05 and M09-04.
