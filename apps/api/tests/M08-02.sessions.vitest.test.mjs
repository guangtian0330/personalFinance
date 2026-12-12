import { memoryAdapter } from 'better-auth/adapters/memory';
import { expect, test } from 'vitest';
import { createSessionHost } from '../src/auth/self-hosted.ts';
import { createApp } from '../src/index.ts';

test('isolated provider registration, logout, recovery and session revocation', async () => {
  const origin = 'https://fixture.invalid';
  const email = 'fixture@example.invalid';
  const database = { user: [], session: [], account: [], verification: [] };
  const inbox = [];
  const sessions = createSessionHost({
    origin,
    secret: crypto.randomUUID(),
    database: memoryAdapter(database),
    async deliverReset(recipient, token) {
      expect(recipient).toBe(email);
      inbox.push(token);
    },
    async resolveActiveMembership(actorId) {
      return { actorId, workspaceId: 'fixture' };
    },
  });
  const app = createApp(
    { runtime: 'local-node', sessions },
    { membershipRole: () => 'owner', ledger: { listAccounts: async () => [] } },
  );
  async function post(path, body, cookie = '', site = origin) {
    const response = await app.request(origin + '/api/v1/auth/' + path, {
      method: 'POST',
      headers: { origin: site, cookie, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    expect(await response.text()).toBe('');
    return response;
  }
  const read = async (cookie) =>
    (await app.request(origin + '/api/v1/private/accounts', { headers: { cookie } })).status;
  expect((await post('sign-out', { actorId: 'untrusted' })).status).toBe(400);
  expect((await post('sign-in/email', { email })).status).toBe(400);
  expect((await post('request-password-reset', { email, redirectTo: origin })).status).toBe(400);
  expect((await post('reset-password', { token: 'x'.repeat(9000) })).status).toBe(400);
  const password = crypto.randomUUID();
  const user = { email, password, name: 'Fixture' };
  expect((await post('sign-up/email', user, '', 'https://other.invalid')).status).toBe(403);
  expect((await post('sign-up/email', user)).status).toBe(204);
  expect(database.user).toHaveLength(1);
  async function login(value) {
    const response = await post('sign-in/email', { email, password: value });
    expect(response.status).toBe(204);
    const header = response.headers.get('set-cookie');
    for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax'])
      expect(header.includes(flag)).toBe(true);
    return header.split(';')[0];
  }
  const first = await login(password);
  expect(await read(first)).toBe(200);
  expect((await post('sign-out', {}, first)).status).toBe(204);
  expect(await read(first)).toBe(401);
  const second = await login(password);
  expect((await post('request-password-reset', { email })).status).toBe(204);
  expect(inbox).toHaveLength(1);
  const reset = { token: inbox[0], newPassword: crypto.randomUUID() };
  expect((await post('reset-password', reset)).status).toBe(204);
  expect(await read(second)).toBe(401);
  expect((await post('reset-password', reset)).status).toBe(400);
  const current = await login(reset.newPassword);
  expect(await read(current)).toBe(200);
  database.session[0].expiresAt = new Date(0);
  expect(await read(current)).toBe(401);
});
