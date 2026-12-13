import {
  mkdtempSync,
  readdirSync,
  rmSync,
  appendFileSync,
  writeFileSync,
  readFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync, backup } from 'node:sqlite';
import { test, expect } from 'vitest';
import { localSnapshots } from '../src/local-snapshots.ts';
import { openLocalLedger } from '../src/local-sqlite.ts';

test('managed snapshots rotate only their own kinds, reject stale, tampered and foreign previews and roll back a failed replacement', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'snap-'));
  const file = join(dir, 'owner.sqlite3'),
    folder = join(dir, 'custom');
  const store = openLocalLedger({ databasePath: file, seedDemoWorkspace: false });
  const db = new DatabaseSync(file);
  try {
    const owner = await store.initializeOwner(false);
    const library = localSnapshots(file, folder, 2);
    const manager = library.attach(db);
    expect(() => localSnapshots(file, folder, 0)).toThrow();
    library.capture(db, 'startup');
    writeFileSync(join(folder, 'unrelated.sqlite3'), 'untouched');
    for (let n = 0; n < 3; n++) library.capture(db, 'startup');
    expect(manager.list()).toHaveLength(2);
    expect(readdirSync(join(folder, 'archive'))).toHaveLength(2);
    expect(readFileSync(join(folder, 'unrelated.sqlite3'), 'utf8')).toBe('untouched');
    const { id, bytes } = manager.download(owner);
    expect(bytes.subarray(0, 15).toString()).toBe('SQLite format 3');
    expect(() => manager.preview('../' + id, owner)).toThrow();
    expect(() => manager.preview(id, { ...owner, workspaceId: 'foreign' })).toThrow();
    const first = manager.preview(id, owner);
    db.exec("UPDATE workspaces SET name='After'");
    await expect(manager.restore(id, first.token, owner)).rejects.toThrow();
    const name = () => db.prepare('SELECT name FROM workspaces').get().name;
    let calls = 0;
    const fault = localSnapshots(file, folder, 2, async (source, path) => {
      await backup(source, path);
      calls++;
      if (calls === 1) throw new Error('Injected failure after write');
    }).attach(db);
    await expect(fault.restore(id, fault.preview(id, owner).token, owner)).rejects.toThrow(
      'Injected failure',
    );
    expect(calls).toBe(2);
    expect(name()).toBe('After');
    const { token } = manager.preview(id, owner);
    const result = await manager.restore(id, token, owner);
    expect(name()).toBe('我的工作区');
    await expect(manager.restore(id, token, owner)).rejects.toThrow();
    const reverse = manager.preview(result.rollback, owner);
    await manager.restore(result.rollback, reverse.token, owner);
    expect(name()).toBe('After');
    const valid = manager.preview(id, owner);
    appendFileSync(join(folder, id), 'tampered');
    await expect(manager.restore(id, valid.token, owner)).rejects.toThrow();
    expect(name()).toBe('After');
  } finally {
    db.close();
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 30000);
