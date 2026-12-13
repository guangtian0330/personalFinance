import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve, win32, posix } from 'node:path';
import { existsSync, linkSync, mkdirSync, mkdtempSync, rmSync, lstatSync } from 'node:fs';
import { DatabaseSync, backup } from 'node:sqlite';

export function defaultLocalDatabasePath(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  home = homedir(),
) {
  if (platform === 'win32')
    return win32.join(
      env.APPDATA && win32.isAbsolute(env.APPDATA)
        ? env.APPDATA
        : win32.join(home, 'AppData', 'Roaming'),
      'FinPath',
      'finpath.sqlite3',
    );
  const base =
    platform === 'darwin'
      ? posix.join(home, 'Library', 'Application Support')
      : env.XDG_DATA_HOME && posix.isAbsolute(env.XDG_DATA_HOME)
        ? env.XDG_DATA_HOME
        : posix.join(home, '.local', 'share');
  return posix.join(base, 'FinPath', 'finpath.sqlite3');
}

function sidecars(file: string) {
  return ['-wal', '-shm', '-journal'].some((ext) => existsSync(file + ext));
}
export function snapshotBeforeOpen(file: string, folder = join(dirname(file), 'backups')) {
  if (!existsSync(file) || lstatSync(file).size === 0) {
    if (sidecars(file)) throw new Error('Database sidecars present without a valid main file');
    return;
  }
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const source = new DatabaseSync(file, { readOnly: true });
  try {
    const destination = join(folder, 'startup-' + crypto.randomUUID() + '.sqlite3');
    source.prepare('VACUUM INTO ?').run(destination);
    return destination;
  } finally {
    source.close();
  }
}

// The source may have committed WAL pages. Publish the SQLite copy only after validation.
export async function prepareLocalPath(
  legacy: string,
  target = defaultLocalDatabasePath(),
  override = process.env.FINPATH_SQLITE_PATH,
) {
  if (override) return resolve(override);
  if (!isAbsolute(target)) throw new Error('Expected an absolute data path');
  if (existsSync(target)) return target;
  if (sidecars(target) || (!existsSync(legacy) && sidecars(legacy)))
    throw new Error('Check local database files');
  if (!existsSync(legacy)) return target;
  if (!lstatSync(legacy).isFile()) throw new Error('Check legacy database');
  mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
  const temporary = mkdtempSync(join(dirname(target), '.finpath-import-'));
  try {
    const staging = join(temporary, 'copy.sqlite3');
    const source = new DatabaseSync(legacy, { readOnly: true });
    try {
      if (!source.prepare('PRAGMA table_info(workspaces)').get())
        throw new Error('Unknown local schema');
      await backup(source, staging);
    } finally {
      source.close();
    }
    const copy = new DatabaseSync(staging, { readOnly: true });
    try {
      if (
        copy.prepare('PRAGMA integrity_check').get()?.integrity_check !== 'ok' ||
        copy.prepare('PRAGMA foreign_key_check').get()
      )
        throw new Error('Check legacy database');
    } finally {
      copy.close();
    }
    linkSync(staging, target);
    return target;
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}
