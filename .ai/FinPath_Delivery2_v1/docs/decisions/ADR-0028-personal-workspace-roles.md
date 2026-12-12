# ADR-0028 — Current membership and personal workspace visibility

Muse 代决，用户 2026-11-29 授权。

D-05 and the database design define personal workspaces first. Each
financial account belongs to one workspace. Its active members can read
the workspace's accounts. Editors and owners can write, and financial
exports and backup validation require ownership. Shared household account
exceptions remain outside this personal-workspace model.

The local resolver joins the provider subject to active membership and
requires exactly one result. Ambiguity fails closed. The server checks
current membership and role on private requests. Cookie writes additionally
require an explicit trusted HTTPS host configuration and matching request
origin. Read-only viewers cannot trigger category initialization. Existing
workspace-scoped composite keys protect related rows at commit.
