# ADR-0024 — Atomic bounded CSV import

「Muse 代决，用户 2026-11-29 授权」.

[API](../architecture/API.md) defines a read-only CSV preview and an explicit
idempotent commit. [SECURITY](../architecture/SECURITY.md) requires private
workspace scoping, no raw financial logging, and safe spreadsheet export.
The [database design](../architecture/DATABASE.md) provides batch evidence.

A header and explicit column mapping identify ISO dates, descriptions, signed
major amounts, native currency and category slug or ID. Date-only values use
workspace local midnight. Positive values are income and negative values are
expenses. Optional reference column values distinguish otherwise identical
rows. Both account counterparts must match the selected asset currency.

A batch is limited to 16 data rows to bound transaction work. The preview gives
row numbers, redacted errors and workspace-bound duplicate fingerprints, with
no writes. Commit revalidates all rows and the preview hash. Any invalid row
rejects the batch. Verified duplicate rows are skipped. The audit marker and
all new balanced journals commit as one batch with existing ledger constraints.
Only evidence hashes and counts are stored in the import audit table.

Spreadsheet-sensitive descriptions are reported and remain literal journal
text. M07-04 must neutralize any formula-leading CSV text on export. Screens and
API errors render text without evaluating it.
