# ADR-0002 — Optional journal classification

Accepted for M02-01 on 2026-11-28.

[Database design](../architecture/DATABASE.md) places the optional reference
on a posting. [API design](../architecture/API.md) accepts an optional
`categoryId` on the transaction request. The income or expense posting
carries the reference, and its response includes the field when present.
Transfers retain their existing request and response shape.

Migration 0002 adds the category tree and a nullable `postings.category_id`.
Existing migrations and rows stay intact. Earlier rows have a null reference
and their API responses omit the field. The database validates a new
reference against the posting's workspace and account flow inside the
atomic journal write. An archived category remains readable for historical
postings and cannot classify new postings.

Categories can be renamed, reparented within their flow and workspace, or
archived. The tree allows three levels, as specified in the
[PRD](../requirements/PRD.md). Archived nodes remain in category lists so
historical references and existing descendant paths can be resolved.
