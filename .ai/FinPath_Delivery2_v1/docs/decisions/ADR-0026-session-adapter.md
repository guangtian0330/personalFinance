# ADR-0026 — Self-hosted session adapter

Muse 代决，用户 2026-11-29 授权

M08-01 selects self-hosted Better Auth for the Hono Worker boundary under
D-12, D-13 and D-14. The evaluated Better Auth 1.7.29 library and its Drizzle
adapter use MIT licensing. Better Auth supports D1 and has email/password
recovery hooks. Auth.js core 0.41.3 uses ISC and its Credentials provider
leaves password storage and recovery to the application. The built-in
recovery flow and D1 support favor Better Auth.

- [D1 support](https://better-auth.com/blog/1-5)
- [Password recovery and session revocation](https://better-auth.com/docs/authentication/email-password)
- [Auth.js Credentials](https://authjs.dev/getting-started/authentication/credentials)

The trusted host supplies the session API and a server-side active membership
lookup. Each private read forwards only the cookie to getSession with cookie
caching disabled. The adapter checks subject consistency and expiry, then
resolves the current actor and workspace. The local mock namespace is
reserved. Missing configuration defaults to anonymous denial. Existing
local development keeps its explicit mock guards.

Only synthetic contract tests inject these dependencies in M08-01. No public
entry point enables sessions. Cookie mutations stay closed until M08-02
implements CSRF protection. Integration must use Secure, HttpOnly and SameSite
cookies, server-side logout invalidation and revocation on password reset.
D1 lacks the transaction mode used by the provider for atomic password and
session updates. Verify failure handling and revocation in controlled staging
before enabling access. Live configuration requires separate authorization
for signing material and recovery delivery.
