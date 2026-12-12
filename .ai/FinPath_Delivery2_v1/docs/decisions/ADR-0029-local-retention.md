# ADR-0029 — Local privacy controls and retention

Muse 代决，用户 2026-11-29 授权。按长期预授权执行，依据 M08-04、
SECURITY §6–9、PRD identity、API 429 约定和 ADR-0028。用户于
2026-12-12 指定可逆方案，现有账本、身份、备份均保留，生产保留期限尚未批准。

Owners export via the existing workspace backup. POST
`/api/v1/private/deletion-request` accepts only `{"action":"request","confirm":true}`
or `{"action":"cancel"}`. The server scopes the latest request to the active
owner and workspace, rechecking membership in the write. Migration 0015
adds only request state. Keep it until manual review, with no automatic
purge. Pending and cancelled receipts never certify erasure.

For a single local instance, cap auth attempts at 20 per minute across the
process app instance (except logout), and bulk and privacy actions at 60 per
minute per authenticated workspace member. Fixed windows count successes too.
This coarse limit can temporarily block other users. Before public use,
require a shared limiter with trusted client attribution. Keep the last 512
action records per instance in memory until restart, with only server request
ID, time, action class and HTTP status. This supplements financial history.
Durable operational audit and backup retention remain launch decisions.
