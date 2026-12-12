import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { test, expect } from 'vitest';
import { createApp } from '../src/index.ts';

test('M08-04 scopes reversible deletion and redacts risky actions', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'finpath-m08-04-'));
  const databasePath = join(folder, 'fixture.sqlite3');
  const store = openLocalLedger({ databasePath, seedDemoWorkspace: false });
  const db = new DatabaseSync(databasePath);
  const origin = 'https://fixture.invalid';
  const sessions = {
    origin,
    resolveActiveMembership: store.resolveActiveMembership,
    api: {
      async getSession({ headers }) {
        const id = headers.get('cookie') === 'fixture=a' ? 'a' : 'b';
        return { user: { id }, session: { userId: id, expiresAt: new Date(Date.now() + 60000) } };
      },
    },
  };
  const securityAudit = [];
  let clock = 0;
  sessions.handle = async () => new Response(null, { status: 400 });
  const app = createApp(
    { runtime: 'deployed', sessions },
    { ...store, securityAudit, securityClock: () => clock },
  );
  const request = (id, path, body, site = origin) =>
    app.request(`${origin}/api/v1/private/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        cookie: `fixture=${id}`,
        origin: site,
        'X-Workspace-Id': 'space-b',
        'Content-Type': 'application/json',
        'Idempotency-Key': 'fixture-key',
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  try {
    for (const id of ['a', 'b']) {
      const ws = `space-${id}`;
      db.prepare('INSERT INTO users(id,auth_provider_subject) VALUES (?,?)').run(id, id);
      db.prepare(
        "INSERT INTO workspaces(id,name,reporting_currency,timezone,created_by) VALUES (?,?,'CAD','UTC',?)",
      ).run(ws, ws, id);
      db.prepare("INSERT INTO memberships(workspace_id,user_id,role) VALUES (?,?,'owner')").run(
        ws,
        id,
      );
    }
    const path = 'deletion-request';
    const confirmed = { action: 'request', confirm: true };
    const rows = () => db.prepare('SELECT workspace_id,user_id,state FROM deletion_requests').all();
    const before = JSON.stringify(store.backup.read('space-a', 'a'));
    for (const body of [
      { action: 'request' },
      { ...confirmed, confirm: false },
      { ...confirmed, workspaceId: 'space-b' },
    ]) {
      expect((await request('a', path, body)).status).toBe(400);
    }
    expect(rows()).toEqual([]);
    expect(await (await request('a', path, confirmed)).json()).toEqual({
      state: 'pending',
      retention: 'manual-review',
    });
    expect(rows()).toEqual([{ workspace_id: 'space-a', user_id: 'a', state: 'pending' }]);
    db.exec("UPDATE memberships SET role='editor' WHERE user_id='b'");
    expect((await request('b', path, confirmed)).status).toBe(404);
    expect((await request('a', path, { action: 'cancel' })).status).toBe(200);
    expect(rows()).toEqual([{ workspace_id: 'space-a', user_id: 'a', state: 'cancelled' }]);
    expect(JSON.stringify(store.backup.read('space-a', 'a'))).toBe(before);
    clock = 60000;
    for (let i = 0; i < 60; i++) expect((await request('a', 'exports/backup')).status).toBe(200);
    expect((await request('a', 'imports/csv/preview', {})).status).toBe(429);
    const auth = (route, site = origin, type = 'application/json') =>
      app.request(`${origin}/api/v1/auth/${route}`, {
        method: 'POST',
        headers: { origin: site, 'Content-Type': type },
        body: JSON.stringify({ email: 'synthetic@example.invalid', password: 'sensitive-fixture' }),
      });
    await auth('sign-in/email', 'https://other.invalid');
    await auth('unknown');
    await auth('sign-in/email', origin, 'text/plain');
    for (let i = 0; i < 20; i++) expect((await auth('sign-in/email')).status).toBe(400);
    const limited = await auth('request-password-reset');
    expect(limited.status).toBe(429);
    expect(limited.headers.get('Retry-After')).toBe('60');
    expect((await auth('sign-out')).status).toBe(400);
    clock += 60000;
    expect((await auth('sign-in/email')).status).toBe(400);
    expect((await request('a', 'exports/backup')).status).toBe(200);
    expect(securityAudit.map((e) => e.action)).toContain('deletion');
    for (const event of securityAudit)
      expect(Object.keys(event).sort()).toEqual(['action', 'at', 'requestId', 'status']);
    expect(JSON.stringify(securityAudit)).not.toMatch(/fixture|space-a|space-b|confirm/);
  } finally {
    db.close();
    store.close();
    rmSync(folder, { recursive: true, force: true });
  }
});
