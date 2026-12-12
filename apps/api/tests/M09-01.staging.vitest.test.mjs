import { copyFileSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { test, expect } from 'vitest';
import { createApp } from '../src/index.ts';

test('M09-01 local staging migrates a copy and isolates failed upgrades', async () => {
  const config = { runtime: 'deployed', appEnv: 'staging' };
  expect(() => createApp({ ...config, mockAuth: 'true' })).toThrow();
  const dir = mkdtempSync(join(tmpdir(), 'finpath-staging-'));
  const baseline = join(dir, 'prior.sqlite');
  const candidate = join(dir, 'candidate.sqlite');
  const failed = join(dir, 'failed.sqlite');
  const migrations = new URL('../../../packages/persistence/migrations/', import.meta.url);
  const inspect = (path, fn) => {
    const db = new DatabaseSync(path);
    try {
      return fn(db);
    } finally {
      db.close();
    }
  };
  try {
    inspect(baseline, (db) => {
      for (const file of readdirSync(migrations)
        .filter((f) => f.endsWith('.sql') && f < '0014')
        .sort()) {
        db.exec(readFileSync(new URL(file, migrations), 'utf8'));
      }
      db.exec("INSERT INTO users(id,auth_provider_subject) VALUES ('fixture','fixture')");
    });
    const prior = readFileSync(baseline);
    copyFileSync(baseline, failed);
    copyFileSync(baseline, candidate);
    const open = (databasePath) => openLocalLedger({ databasePath, seedDemoWorkspace: false });
    inspect(failed, (db) => db.exec('CREATE INDEX deletion_requests ON users(id)'));
    expect(() => open(failed)).toThrow(/deletion_requests/);
    function check(path, upgraded) {
      inspect(path, (db) => {
        expect(db.prepare('SELECT id FROM users').all()).toEqual([{ id: 'fixture' }]);
        expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
        for (const name of ['import_batches', 'deletion_requests']) {
          expect(
            Boolean(
              db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name),
            ),
          ).toBe(upgraded);
        }
      });
    }
    check(failed, false);
    for (let i = 0; i < 2; i++) {
      const store = open(candidate);
      try {
        const app = createApp(config, store);
        expect((await app.request('/health')).status).toBe(200);
        expect((await app.request('/api/v1/private/accounts')).status).toBe(401);
      } finally {
        store.close();
      }
      check(candidate, true);
    }
    const rollback = join(dir, 'rollback.sqlite');
    copyFileSync(baseline, rollback);
    check(rollback, false);
    expect(readFileSync(baseline).equals(prior)).toBe(true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
