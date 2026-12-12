import { expect, test, vi } from 'vitest';
import { createApp } from '../src/index.ts';
import { AuthConfigurationError } from '../src/auth.ts';

const url = 'https://fixture.invalid/api/v1/private/accounts';
const headers = { Cookie: 'fixture=opaque', Authorization: 'ignored', 'X-Workspace-Id': 'foreign' };
const identity = { actorId: 'fixture-user', workspaceId: 'fixture-space' };
function fixture() {
  const session = { userId: 'subject', expiresAt: new Date(Date.now() + 60000) };
  const api = { getSession: vi.fn(async () => ({ session, user: { id: 'subject' } })) };
  const resolveActiveMembership = vi.fn(async () => identity);
  const listAccounts = vi.fn(async () => []);
  const sessions = { api, resolveActiveMembership };
  const app = createApp(
    { runtime: 'deployed', sessions },
    { membershipRole: () => 'owner', ledger: { listAccounts } },
  );
  return { app, api, session, resolveActiveMembership, listAccounts, sessions };
}

test('a private route reads only the verified session and resolves membership every time', async () => {
  const { app, api, resolveActiveMembership, listAccounts } = fixture();
  expect((await app.request(url, { headers })).status).toBe(200);
  const input = api.getSession.mock.calls[0][0];
  expect([...input.headers]).toEqual([['cookie', headers.Cookie]]);
  expect(input.query.disableCookieCache).toBe(true);
  expect(resolveActiveMembership).toHaveBeenCalledWith('subject');
  expect(listAccounts).toHaveBeenCalledWith(identity.workspaceId);
  resolveActiveMembership.mockResolvedValue(null);
  expect((await app.request(url, { headers })).status).toBe(401);
  expect(listAccounts).toHaveBeenCalledTimes(1);
  expect((await app.request(url, { method: 'POST', headers })).status).toBe(401);
});

test.each(['preview', 'staging', 'production'])('closed session boundary in %s', async (appEnv) => {
  const { sessions, session, resolveActiveMembership, api } = fixture();
  const config = { runtime: 'deployed', appEnv };
  expect(() => createApp({ ...config, sessions, mockAuth: 'true' })).toThrow(
    AuthConfigurationError,
  );
  expect(() => createApp({ ...config, sessions: {} })).toThrow(AuthConfigurationError);
  expect((await createApp(config).request(url, { headers })).status).toBe(401);
  const app = createApp({ ...config, sessions });
  expect((await app.request(url)).status).toBe(401);
  expect(api.getSession).not.toHaveBeenCalled();
  for (const member of [
    { ...identity, actorId: 'synthetic-local-developer' },
    { ...identity, workspaceId: 'synthetic-local-workspace' },
  ]) {
    resolveActiveMembership.mockResolvedValueOnce(member);
    expect((await app.request(url, { headers })).status).toBe(401);
  }
  api.getSession.mockResolvedValueOnce(null);
  expect((await app.request(url, { headers })).status).toBe(401);
  session.userId = 'other';
  expect((await app.request(url, { headers })).status).toBe(401);
  session.userId = 'subject';
  session.expiresAt = new Date(0);
  expect((await app.request(url, { headers })).status).toBe(401);
  expect(resolveActiveMembership).toHaveBeenCalledTimes(2);
});
