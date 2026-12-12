import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { test, expect } from 'vitest';
import { createApp } from '../src/index.ts';

test('IT-005 scopes reads, nested writes, exports and current roles across personal workspaces', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'finpath-m08-03-'));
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
  const app = createApp({ runtime: 'deployed', sessions }, store);
  const request = (id, path, body, site = origin) =>
    app.request(origin + '/api/v1/private/' + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        cookie: 'fixture=' + id,
        origin: site,
        'X-Workspace-Id': 'space-b',
        'Content-Type': 'application/json',
        'Idempotency-Key': 'fixture-key',
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  try {
    for (const id of ['a', 'b']) {
      const ws = 'space-' + id;
      db.prepare('INSERT INTO users(id,auth_provider_subject) VALUES (?,?)').run(id, id);
      db.prepare(
        "INSERT INTO workspaces(id,name,reporting_currency,timezone,created_by) VALUES (?,?,'CAD','UTC',?)",
      ).run(ws, ws, id);
      db.prepare("INSERT INTO memberships(workspace_id,user_id,role) VALUES (?,?,'owner')").run(
        ws,
        id,
      );
      for (const kind of ['asset', 'income', 'expense']) {
        const key = kind + '-' + id;
        db.prepare(
          "INSERT INTO accounts(workspace_id,id,name,account_kind,currency) VALUES (?,?,?,?,'CAD')",
        ).run(ws, key, key, kind);
      }
      await store.categories.list(ws);
      await store.goals.create(
        ws,
        id,
        {
          id: 'goal-' + id,
          title: 'Fixture ' + id,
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
    const incomplete = createApp({ runtime: 'deployed', sessions }, { ledger: store.ledger });
    expect(
      (
        await incomplete.request(origin + '/api/v1/private/accounts', {
          headers: { cookie: 'fixture=a' },
        })
      ).status,
    ).toBe(401);
    expect(() =>
      createApp(
        { runtime: 'deployed', sessions: { ...sessions, origin: 'http://fixture.invalid' } },
        store,
      ),
    ).toThrow();
    const transfer = {
      kind: 'transfer',
      amount: { currency: 'CAD', amountMinor: '10' },
      fromAccountId: 'asset-a',
      toAccountId: 'asset-b',
      description: 'Fixture',
      occurredAt: '2028-01-01T12:00:00Z',
    };
    expect((await request('a', 'transactions', transfer)).status).toBe(404);
    expect(
      (
        await request('a', 'goals/goal-b/transition', {
          to: 'queued',
          reason: 'Fixture',
          expectedVersion: 1,
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await request(
          'a',
          'goals/goal-a/transition',
          { to: 'queued', reason: 'Fixture', expectedVersion: 1 },
          'https://other.invalid',
        )
      ).status,
    ).toBe(401);
    for (const id of ['a', 'b']) {
      expect((await read(id, 'accounts')).map((row) => row.id)).toEqual([
        'asset-' + id,
        'expense-' + id,
        'income-' + id,
      ]);
      expect((await read(id, 'goals')).map((row) => row.id)).toEqual(['goal-' + id]);
      expect((await read(id, 'transactions?pageSize=1')).items).toEqual([]);
      expect((await read(id, 'exports/backup')).workspaceId).toBe('space-' + id);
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
    expect(
      (
        await request('a', 'imports/csv/commit', {
          request: input,
          previewHash: preview.previewHash,
        })
      ).status,
    ).toBe(422);
    expect(await read('b', 'exports/backup')).toEqual(backup);
    const role = db.prepare("UPDATE memberships SET role=? WHERE user_id='a'");
    role.run('viewer');
    expect((await request('a', 'exports/backup')).status).toBe(404);
    const update = { to: 'queued', reason: 'Fixture', expectedVersion: 1 };
    expect((await request('a', 'goals/goal-a/transition', update)).status).toBe(404);
    role.run('editor');
    expect((await request('a', 'goals/goal-a/transition', update)).status).toBe(200);
    db.exec("UPDATE memberships SET status='inactive' WHERE user_id='a'");
    expect((await request('a', 'accounts')).status).toBe(401);
  } finally {
    db.close();
    store.close();
    rmSync(folder, { recursive: true, force: true });
  }
});
