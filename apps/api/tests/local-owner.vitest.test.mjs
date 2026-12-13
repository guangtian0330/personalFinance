import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { expect, test } from 'vitest';
import { createApp } from '../src/index.ts';

test('empty owner workspace is durable, same-origin only and cannot be switched by headers', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'owner-'));
  const options = { databasePath: join(dir, 'data.sqlite3'), seedDemoWorkspace: false };
  let store = openLocalLedger(options);
  try {
    const owner = await store.initializeOwner(false);
    expect((await store.categories.list(owner.workspaceId, false)).length).toBeGreaterThan(0);
    const deps = { ...store, standaloneOwner: owner, loopbackPort: 8787 };
    expect(() => createApp({ runtime: 'deployed' }, deps)).toThrow();
    const app = createApp({ runtime: 'local-node' }, deps);
    const origin = 'http://127.0.0.1:8787',
      url = origin + '/api/v1/private/accounts';
    const read = () => app.request(url, { headers: { 'X-Workspace-Id': 'foreign' } });
    expect(await (await read()).json()).toEqual([]);
    const save = (source) =>
      app.request(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': 'example',
          ...(source ? { Origin: source } : {}),
        },
        body: JSON.stringify({ name: 'Synthetic', kind: 'asset', currency: 'CAD' }),
      });
    expect((await save()).status).toBe(401);
    expect((await save('https://foreign.invalid')).status).toBe(401);
    expect((await save(origin)).status).toBe(201);
    store.close();
    store = openLocalLedger(options);
    expect(await store.initializeOwner(false)).toEqual(owner);
    await expect(store.initializeOwner(true)).rejects.toThrow();
    expect(await store.ledger.listAccounts(owner.workspaceId)).toHaveLength(1);
    const active = createApp({ runtime: 'local-node' }, { ...deps, ...store });
    const db = new DatabaseSync(options.databasePath);
    try {
      db.exec("UPDATE memberships SET role='viewer'");
      expect((await active.request(url)).status).toBe(401);
      await expect(store.initializeOwner(false)).rejects.toThrow();
    } finally {
      db.close();
    }
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
test('legacy local owner keeps accounts, multiple workspaces are never automatically selected', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'legacy-'));
  const databasePath = join(dir, 'data.sqlite3');
  const store = openLocalLedger({ databasePath, seedDemoWorkspace: true });
  try {
    const demo = await store.initializeOwner(true);
    expect(await store.initializeOwner(false)).toEqual(demo);
    expect((await store.ledger.listAccounts(demo.workspaceId)).length).toBeGreaterThan(0);
    const db = new DatabaseSync(databasePath);
    try {
      db.exec(
        "INSERT INTO workspaces(id,name,reporting_currency,timezone,created_by) SELECT 'other','other',reporting_currency,timezone,created_by FROM workspaces",
      );
      await expect(store.initializeOwner(false)).rejects.toThrow();
    } finally {
      db.close();
    }
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
