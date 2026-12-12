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
