# M09-04 local recovery and incident handbook

Only disposable synthetic data is authorized. The drill takes no path, account,
token or live database input. It restores an entire SQLite snapshot to a fresh
directory. The M07 portable export is a separate workspace-scoped artifact.

## Repeat and witness

From a clean checkout with pinned Node and pnpm, install with
`pnpm install --frozen-lockfile`, then run `pnpm build` and
`pnpm exec vitest run M09-04 M07-04 --reporter=verbose`. A second reviewer
runs the same command independently. Record revision, OS, time, byte length,
RECOVERY counts, comparison result and exceptions. Do not retain payloads.
The drill removes only its own temporary fixtures.

1. Freeze writers, close the synthetic ledger and capture source inventory.
   SQLite backup includes committed data. Record the snapshot SHA-256 and
   independent source schema and sorted row digests, including empty tables.
2. Reject truncated and altered bytes against the trusted manifest. Reject
   any existing destination. Never reuse a failed or interrupted directory.
   Check the copied file hash and open read-only. Verify integrity, foreign
   keys, exact workspace, schema, every table digest and currency totals.
3. Require the verification marker after the comparison. An interruption
   before verification or a foreign workspace must leave no marker. Start
   a new candidate for retry. Reopen through the ledger without demo seeding,
   check goal state and availability, repeat inventory and compare untouched
   original and archive. A marker alone never authorizes cutover.
4. Local reference on 2026-12-12, Linux Node 24.22.3, 278528 bytes,
   9.13 ms from checksum to verified copy including comparison. This excludes
   backup, application restart and service recovery. No RTO or RPO guarantee.
   Expect 21 tables, six accounts, nine categories, one workspace, user,
   membership, journal, budget version, budget line, goal, reservation and
   cancelled deletion request each, three goal events and two postings.
   CAD debit and credit each 12000 minor, reserved 5000, available 7000.
   Remaining tables are empty. The test does not exercise populated history
   in those tables.

## Incident and rollback

On a tenant boundary failure, integrity mismatch or unexpected balance, stop
writes and isolate the candidate immediately. Escalate to the incident owner
and security reviewer. Preserve the prior revision and snapshot read-only.
Record UTC interval, revision, action class, request ID, status and aggregate
counts. Exclude bodies, cookies, tokens, email, SQL and financial identifiers.
Alert on any failed backup or verification. Investigate repeated 5xx/429,
stale snapshots and M09-03 capacity warnings before accepting new traffic.
These are operator instructions. No monitoring service is provisioned.

Use a compatible prior app with its frozen database copy as in M09-01. If
writes occurred since snapshot, keep service restricted and reconcile the
delta including idempotency history before switching. Require independent
comparison and owner clearance. Never overwrite the source or merge tenants.

Hosted D1 recovery remains untested. Before any authorized hosted drill,
verify the binding and available recovery window, obtain a protected
consistent export and separately authenticated manifest, restore only to
a new isolated staging database and repeat independent checks. Stop if only
in-place recovery is available. Encryption/key loss, malicious manifest
replacement, unavailable provider identity state, concurrent writes,
storage exhaustion and regional loss remain unverified. No release clearance.
