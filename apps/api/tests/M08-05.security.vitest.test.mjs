import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { test, expect, vi } from 'vitest';
import { createApp } from '../src/index.ts';

import { memoryAdapter } from 'better-auth/adapters/memory';
import { createSessionHost } from '../src/auth/self-hosted.ts';

test('M08-05 IT-005 binds provider cookies to isolated workspaces throughout the session', async () => {
  expect(() =>
    createApp({ runtime: 'deployed', appEnv: 'production', mockAuth: 'true' }),
  ).toThrow();
  const folder = mkdtempSync(join(tmpdir(), 'finpath-m08-05-'));
  const databasePath = join(folder, 'fixture.sqlite3');
  const store = openLocalLedger({ databasePath, seedDemoWorkspace: false });
  const db = new DatabaseSync(databasePath);
  const origin = 'https://fixture.invalid';

  const database = { user: [], session: [], account: [], verification: [] };
  const securityAudit = [];
  const sessions = createSessionHost({
    origin,
    database: memoryAdapter(database),
    secret: crypto.randomUUID(),
    resolveActiveMembership: store.resolveActiveMembership,
    async deliverReset() {
      throw new Error('Unexpected reset');
    },
  });
  const app = createApp({ runtime: 'deployed', sessions }, { ...store, securityAudit });
  const cookies = {};
  const logs = ['log', 'warn', 'error', 'info', 'debug'].map((key) =>
    vi.spyOn(console, key).mockImplementation(() => {}),
  );
  const call = (path, body, cookie = '', site = origin) =>
    app.request(`${origin}/api/v1/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        cookie,
        origin: site,
        'Content-Type': 'application/json',
        'Idempotency-Key': 'fixture-key',
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  const request = (id, path, body, site) => call(`private/${path}`, body, cookies[id], site);
  const password = crypto.randomUUID();
  try {
    for (const path of [
      'accounts',
      'transactions',
      'goals',
      'exports/backup',
      'exports/csv',
      'categories',
      'preferences',
      'budgets',
      'reports/net-worth',
      'scenarios',
      'funding-plans',
    ]) {
      expect((await request('anonymous', path)).status, path).toBe(401);
    }
    for (const path of [
      'imports/csv/commit',
      'backups/validate',
      'deletion-request',
      'transactions',
      'goals',
    ]) {
      expect((await request('anonymous', path, {})).status, path).toBe(401);
    }
    for (const id of ['a', 'b']) {
      const email = `${id}@fixture.invalid`;
      expect(
        (await call('auth/sign-up/email', { name: 'Synthetic', email, password })).status,
      ).toBe(204);
      const login = await call('auth/sign-in/email', { email, password });
      expect(login.status).toBe(204);
      cookies[id] = login.headers.get('set-cookie').split(';')[0];
      const subject = database.user.find((u) => u.email === email).id;
      const ws = `space-${id}`;
      db.prepare('INSERT INTO users(id,auth_provider_subject) VALUES (?,?)').run(id, subject);
      db.prepare(
        "INSERT INTO workspaces(id,name,reporting_currency,timezone,created_by) VALUES (?,?,'CAD','UTC',?)",
      ).run(ws, ws, id);
      db.prepare("INSERT INTO memberships(workspace_id,user_id,role) VALUES (?,?,'owner')").run(
        ws,
        id,
      );
      for (const kind of ['asset', 'income', 'expense']) {
        const key = `${kind}-${id}`;
        db.prepare(
          "INSERT INTO accounts(workspace_id,id,name,account_kind,currency) VALUES (?,?,?,?,'CAD')",
        ).run(ws, key, key, kind);
      }
      await store.categories.list(ws);
      await store.goals.create(
        ws,
        id,
        {
          id: `goal-${id}`,
          title: `Fixture ${id}`,
          goalType: 'simple',
          target: { currency: 'CAD', amountMinor: 100n },
          components: [],
          deadline: null,
        },
        new Date().toISOString(),
      );
    }
    const read = async (id, path) => {
      const response = await request(id, path);
      expect(response.status, path).toBe(200);
      return response.json();
    };
    const transfer = {
      kind: 'transfer',
      amount: { currency: 'CAD', amountMinor: '10' },
      fromAccountId: 'asset-a',
      toAccountId: 'asset-b',
      description: 'Fixture',
      occurredAt: '2028-01-01T12:00:00Z',
    };

    const refusal = await request('a', 'transactions', transfer);
    expect(refusal.status).toBe(404);
    expect(await refusal.text()).not.toMatch(/asset-b|stack|Fixture/);
    expect((await request('a', 'transactions', transfer, 'https://other.invalid')).status).toBe(
      401,
    );
    expect(
      (
        await request('a', 'goals/goal-b/transition', {
          to: 'queued',
          reason: 'Fixture',
          expectedVersion: 1,
        })
      ).status,
    ).toBe(404);
    for (const id of ['a', 'b']) {
      expect((await read(id, 'accounts')).map((row) => row.id)).toEqual([
        `asset-${id}`,
        `expense-${id}`,
        `income-${id}`,
      ]);
      expect((await read(id, 'goals')).map((row) => row.id)).toEqual([`goal-${id}`]);
      expect((await read(id, 'transactions?pageSize=1')).items).toEqual([]);
      expect((await read(id, 'exports/backup')).workspaceId).toBe(`space-${id}`);
    }
    const backup = await read('b', 'exports/backup');
    expect((await request('a', 'backups/validate', backup)).status).toBe(404);
    const input = {
      csv: 'Date,Memo,Amount,Currency,Category\n2028-01-01,Fixture,-1,CAD,groceries',
      mapping: { date: 0, description: 1, amount: 2, currency: 3, category: 4 },
      cashAccountId: 'asset-b',
      expenseAccountId: 'expense-a',
      incomeAccountId: 'income-a',
    };
    const preview = await (await request('a', 'imports/csv/preview', input)).json();

    expect(preview.ready).toBe(false);
    const invalid = await request('a', 'imports/csv/preview', {
      ...input,
      cashAccountId: 'asset-a',
      csv: input.csv.replace('-1', '=1+1'),
    });
    expect((await invalid.json()).ready).toBe(false);
    expect(db.prepare('SELECT count(*) AS n FROM journal_transactions').get().n).toBe(0);
    db.exec("UPDATE memberships SET role='viewer' WHERE user_id='a'");
    expect((await request('a', 'exports/backup')).status).toBe(404);
    expect(
      (await request('a', 'deletion-request', { action: 'request', confirm: true })).status,
    ).toBe(404);
    const sessionTokens = database.session.map((row) => row.token);
    expect((await call('auth/sign-out', {}, cookies.a)).status).toBe(204);
    expect((await request('a', 'accounts')).status).toBe(401);
    expect((await request('b', 'accounts')).status).toBe(200);
    database.session.find(
      (row) => row.userId === database.user.find((user) => user.email === 'b@fixture.invalid').id,
    ).expiresAt = new Date(0);
    expect((await request('b', 'accounts')).status).toBe(401);
    expect(securityAudit.length).toBeGreaterThan(0);
    const output = JSON.stringify([securityAudit, logs.map((spy) => spy.mock.calls)]);
    for (const sensitive of [
      password,
      cookies.a.split('=')[1],
      cookies.b.split('=')[1],
      '@fixture.invalid',
      'asset-a',
      'asset-b',
      'Fixture',
      ...sessionTokens,
    ])
      expect(output.includes(sensitive)).toBe(false);
  } finally {
    for (const spy of logs) spy.mockRestore();
    db.close();
    store.close();
    rmSync(folder, { recursive: true, force: true });
  }
}, 20000);
