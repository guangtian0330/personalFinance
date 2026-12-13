import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { expect, test } from 'vitest';
import { createApp } from '../src/index.ts';
test('annual budget snapshots preserve the states before draft creation and before activation', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'annual-'));
  const store = openLocalLedger({
    databasePath: join(dir, 'annual.sqlite'),
    seedDemoWorkspace: true,
  });
  try {
    const app = createApp(
      { runtime: 'local-node', appEnv: 'development', mockAuth: 'true' },
      store,
    );
    const post = (path, data) =>
      app.request('http://127.0.0.1:8787/api/v1/private/budgets' + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
    await store.categories.list('synthetic-local-workspace');
    const draft = await (
      await post('', {
        currency: 'CAD',
        periodType: 'annual',
        periodStart: '2024-01-01',
        periodEnd: '2025-01-01',
        lines: [
          { categoryId: 'default:expense:food', planned: { amountMinor: '500', currency: 'CAD' } },
        ],
      })
    ).json();
    expect(
      (await post('/' + draft.id + '/activate', { expectedVersion: draft.revision })).status,
    ).toBe(200);
    const folder = join(dir, 'backups');
    const states = readdirSync(folder).map((file) => {
      const db = new DatabaseSync(join(folder, file), { readOnly: true });
      try {
        return (
          db.prepare('SELECT state FROM budget_versions WHERE id=?').get(draft.id)?.state ??
          'absent'
        );
      } finally {
        db.close();
      }
    });
    expect(states.sort()).toEqual(['absent', 'draft']);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
