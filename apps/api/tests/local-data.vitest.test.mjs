import {
  defaultLocalDatabasePath,
  openLocalLedger,
  prepareLocalPath,
} from '@finpath/persistence/local-sqlite';
import { writeFileSync, mkdtempSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
test('FinPath data directory follows the OS convention', () => {
  expect(defaultLocalDatabasePath('win32', { APPDATA: 'D:\\Roaming' }, 'C:\\Users\\test')).toBe(
    'D:\\Roaming\\FinPath\\finpath.sqlite3',
  );
  expect(defaultLocalDatabasePath('darwin', {}, '/home/test')).toBe(
    '/home/test/Library/Application Support/FinPath/finpath.sqlite3',
  );
  expect(defaultLocalDatabasePath('linux', { XDG_DATA_HOME: '/data' }, '/home/test')).toBe(
    '/data/FinPath/finpath.sqlite3',
  );
  expect(defaultLocalDatabasePath('linux', { XDG_DATA_HOME: 'relative' }, '/home/test')).toBe(
    '/home/test/.local/share/FinPath/finpath.sqlite3',
  );
});
test('override bypasses import, WAL migration leaves original intact and never overwrites target', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'paths-'));
  try {
    const legacy = join(dir, '.local-data', 'finpath.sqlite3'),
      target = join(dir, 'FinPath', 'finpath.sqlite3');
    const original = openLocalLedger({ databasePath: legacy, seedDemoWorkspace: true });
    const writer = new DatabaseSync(legacy);
    try {
      writer.exec("UPDATE workspaces SET name='Before'");
      expect(await prepareLocalPath(legacy, target, legacy)).toBe(legacy);
      expect(existsSync(target)).toBe(false);
      expect(await prepareLocalPath(legacy, target, '')).toBe(target);
      writer.exec("UPDATE workspaces SET name='After'");
      expect(await prepareLocalPath(legacy, target, '')).toBe(target);
      expect(writer.prepare('SELECT name FROM workspaces').get().name).toBe('After');
    } finally {
      writer.close();
      original.close();
    }
    openLocalLedger({ databasePath: target, seedDemoWorkspace: false }).close();
    const folder = join(dir, 'FinPath', 'backups');
    for (const path of [target, join(folder, readdirSync(folder)[0])]) {
      const db = new DatabaseSync(path, { readOnly: true });
      try {
        expect(db.prepare('SELECT name FROM workspaces').get().name).toBe('Before');
      } finally {
        db.close();
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test('orphaned legacy WAL blocks empty start and failed import leaves only the original', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'interrupted-'));
  try {
    const legacy = join(dir, 'old.sqlite3'),
      target = join(dir, 'new.sqlite3');
    writeFileSync(legacy + '-wal', 'fixture');
    await expect(prepareLocalPath(legacy, target, '')).rejects.toThrow();
    expect(existsSync(legacy + '-wal')).toBe(true);
    const invalid = join(dir, 'unknown.sqlite3');
    new DatabaseSync(invalid).close();
    await expect(prepareLocalPath(invalid, target, '')).rejects.toThrow();
    expect(readdirSync(dir).sort()).toEqual(['old.sqlite3-wal', 'unknown.sqlite3']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
