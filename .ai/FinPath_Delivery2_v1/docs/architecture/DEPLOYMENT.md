# Deployment and platform plan

## Local-first development environment (not product offline-first)

Windows Native PowerShell, repo `D:\myWORK\project\finpath`. Git SSH remote `git@github.com:guangtian0330/personalFinance.git` if verified locally. Node LTS per tool compatibility; pnpm selected in M00-01. Keep Node versions pinned using standard config and lockfile; `pnpm install --frozen-lockfile` on CI. Codex does not reinitialize Git or move folders.

## Target Web stack

React + Vite static assets, Hono Worker API, Cloudflare D1 (SQLite-style database) through Drizzle. Hosting choice is *proposed* and may change with workload or auth constraints. D1 local dev and hosted use separate bindings/DBs. Migrations tested both in local SQLite-compatible integration and D1 target where feasible.

Cloudflare Workers Free 2026-10: 100,000 requests/day and 10ms CPU per request; check current policy before deploy. Request-level optimization and stochastic scenarios are not suitable for an assumed free synchronous Worker without benchmarks.

## Environments

- Development: fake users, seeded artificial transactions, temporary DB.
- Staging: authentication enabled, no unprotected public MockAuth; synthetic data only until security verified.
- Production: isolated DB, controlled migrations, platform secrets, custom domain/TLS, observability with sanitized logs, migration backups and rollback plan.

## Later platforms

Tauri Windows packaging: reuse web app and typed API, but actual offline persistence requires separate sync/merge architecture. WeChat Taro: build dedicated mini-program UI; reuse domain contracts/API and only platform-neutral business logic. Browser DOM UI cannot simply be copied over.

## Release checklist

CI green, dependency license/SBOM reviewed, API/DB migrations validated, tenant E2E checks, privacy export, recovery rehearsal, limit load test, hosting costs/quotas reviewed, deployment rollback documented, user sign-off. Never auto-deploy from a Step unless explicitly requested.

Sources: https://developers.cloudflare.com/workers/static-assets/ ; https://developers.cloudflare.com/workers/platform/limits/ ; https://developers.cloudflare.com/d1/platform/limits/ .

## M09-01 controlled local staging

Use the pinned Node and pnpm versions, a clean checkout and
`pnpm install --frozen-lockfile`. Run `pnpm typecheck`, then
`node apps/web/staging-build.mjs`. It prints a new temporary asset directory
and a SHA-256 file manifest. Compare manifests on the same OS and toolchain.
Staging mode disables dotenv loading and client environment prefixes. Keep the
output local. No listener, platform login, secret or upload is required.

Run `pnpm exec vitest run M09-01 M08-05`. This checks two independent asset
builds, local Better Auth isolation and a disposable staging database using
the SQLite D1-compatible adapter. The deployed-mode handler without a provider
must return 401 for private data and reject mock startup. This is the
2026-12-12 authorized local substitute. No hosted binding has been provisioned.

1. Quiesce writers and close SQLite handles before copying a checkpointed
   synthetic baseline. Keep the old app and baseline immutable. Use separate
   candidate paths, never the default local ledger.
2. The fixture applies migrations through 0013, forks the file, then opens
   the candidate twice through the normal migration runner. Check the seed,
   0014/0015 tables, foreign keys and anonymous denial. On a separate copy,
   a conflicting index forces 0015 to fail. Verify 0014 rolled back too.
3. On failure retain the prior version. Rehearse rollback by opening a fresh
   copy of the prior database with prior-schema checks and verifying the
   original bytes. Never downgrade in place. After new writes, stop and
   reconcile them before switching. This rehearsal covers a frozen baseline.

Any hosted rehearsal still requires a dedicated staging D1 binding distinct
from development and production, verified TLS and provider configuration,
isolated reset delivery and platform-managed secrets. Never put those values
in client assets, source, CI output or a committed environment file. Keep
public deployment blocked pending hosted evidence and release review.

## M09-03 capacity evidence, 2026-12-12

Cloudflare primary documentation checked on 2026-12-12 at revision
[bc813aea](https://github.com/cloudflare/cloudflare-docs/tree/bc813aea25f61510d78263bf2d84b96aa26dc553/src/content).
[Workers Free](https://developers.cloudflare.com/workers/platform/limits/)
allows 100,000 requests/day and 10 ms CPU per HTTP request.
[D1 Free](https://developers.cloudflare.com/d1/platform/limits/) lists 50
queries per invocation (a batch counts once) and 500 MB per database.
[D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) lists
5 million rows read/day, 100,000 rows written/day and 5 GB total storage.

After build run `pnpm exec vitest run M09-03 --reporter=verbose`.
ADR-0030 defines the approved local profile. Raw output transcribed to
`tests/performance/M09-03.linux.csv`. Linux Node 24.22.3, in-process Hono
with local mock, SQLite, one process, cold samples included. Each row is one
request or concurrent group. Nearest-rank p95 below is the maximum for small
samples. CPU includes the process, instrumentation and SQLite. Prepares count
SQLite prepare calls. Neither measures hosted CPU or billable D1 rows.

| Work per sample | Samples | Wall ms p95 | CPU ms p95 | Prepares p95 |
| --- | ---: | ---: | ---: | ---: |
| Income | 120 | 5.391 | 7.757 | 7 |
| 25-row page | 3 | 15.351 | 19.171 | 51 |
| Eight pages | 3 | 71.833 | 117.268 | 408 |
| Seven pages plus denied foreign write | 1 | 49.515 | 52.195 | 359 |
| Concurrent activation pair | 1 | 2.477 | 2.136 | 6 |
| Twelve-month preview | 5 | 10.079 | 12.530 | 1 |

120 balanced journals and 240 postings persisted. Three eight-way groups
returned 600 transaction items. One activation won, the other received 409.
SQLite pages occupied 438,272 bytes excluding WAL. Four incomes, three single
pages and one forecast exceeded the local 10 ms screen. Each single page
needed 51 prepares. Do not size a free deployment from these measurements.

Before launch measure actual Worker CPU, D1 rows_read/rows_written including
indexes, storage and batch counts. Test smaller pages and batched posting
reads. Limit concurrent reads and move expensive scenario exploration to
client-side preview or separately approved compute, with server revalidation
before confirmation. At daily quota exhaustion defer background work and
reject unavailable writes without success acknowledgments. Reconcile and
retry with the same key after recovery. Boundary tests simulate below, at
and over quota numerically. They do not exhaust a hosted service or prove
production backpressure. No runtime optimization or tier change was made.
