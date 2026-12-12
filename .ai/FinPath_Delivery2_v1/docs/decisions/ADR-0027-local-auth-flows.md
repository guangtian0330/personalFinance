# ADR-0027 — Local authentication flow validation

Muse 代决，用户 2026-11-29 授权。用户于 2026-12-12 批准以隔离本地验证替代外部预发布服务。

M08-02 uses the provider selected in ADR-0026. A trusted host supplies the
database, HTTPS origin, signing material, membership resolver and recovery
delivery callback. Private resource access still requires current membership.
The host accepts same-origin JSON POST for the five account operations only.
The browser uses HttpOnly secure session cookies. Responses omit provider
payloads, including session tokens. Recovery uses a single-use code sent
through the callback and submitted in a POST body. Registration and recovery
requests return generic feedback to avoid disclosing account existence.

The local test runs Better Auth with its in-memory adapter, process-only
random fixture values and a test inbox. It exercises logout, expiry and
reset revocation through the private account route. Browser checks cover
form feedback and redaction. Hosted D1, external mail delivery and public
access are outside this local verification. Default startup remains closed.
