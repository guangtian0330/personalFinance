import { createHash, randomBytes } from 'node:crypto';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  renameSync,
  copyFileSync,
  existsSync,
  statSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';

type Kind = 'startup' | 'write' | 'export' | 'rollback';
type Owner = { workspaceId: string; actorId: string };
const hash = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex');
const schema = (db: DatabaseSync) =>
  JSON.stringify(
    db
      .prepare(
        "SELECT type,name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name",
      )
      .all(),
  );

function inspect(db: DatabaseSync, expected: string, owner: Owner) {
  if (
    schema(db) !== expected ||
    db.prepare('PRAGMA integrity_check').get()?.integrity_check !== 'ok' ||
    db.prepare('PRAGMA foreign_key_check').get()
  )
    throw new Error('Invalid snapshot');
  const spaces = db.prepare('SELECT id FROM workspaces').all();
  if (
    spaces.length !== 1 ||
    spaces[0]?.id !== owner.workspaceId ||
    !db
      .prepare(`SELECT 1 FROM memberships m JOIN users u ON u.id=m.user_id JOIN workspaces w ON w.id=m.workspace_id
      WHERE m.user_id=? AND m.workspace_id=? AND m.role='owner' AND m.status='active' AND w.created_by=m.user_id
      AND u.auth_provider_subject IS NULL AND u.email_normalized IS NULL`)
      .get(owner.actorId, owner.workspaceId)
  )
    throw new Error('Owner mismatch');
  if (
    db
      .prepare(`SELECT 1 FROM journal_transactions j LEFT JOIN postings p ON p.transaction_id=j.id AND p.workspace_id=j.workspace_id
     GROUP BY j.id,p.currency HAVING count(p.id)<2 OR sum(CASE p.side WHEN 'debit' THEN p.amount_minor ELSE -p.amount_minor END)<>0 LIMIT 1`)
      .get()
  )
    throw new Error('Unbalanced snapshot');
  const count = (table: string) =>
    Number(db.prepare('SELECT COUNT(*) AS n FROM ' + table).get()?.n);
  return {
    accounts: count('accounts'),
    transactions: count('journal_transactions'),
    goals: count('goals'),
    budgets: count('budget_versions'),
  };
}

export function localSnapshots(
  file: string,
  folder = resolve(process.env.FINPATH_BACKUP_DIR || join(dirname(file), 'backups')),
  keep = Number(process.env.FINPATH_BACKUP_KEEP ?? 7),
  copy = backup,
) {
  if (!Number.isSafeInteger(keep) || keep < 1 || keep > 365)
    throw new RangeError('Invalid backup retention');
  const prefix = 'fp-' + hash(resolve(file)).slice(0, 16) + '-';
  const pattern =
    /^(startup|write|export|rollback)-(\d{13})-([a-f0-9]{16})-([a-f0-9]{64})\.sqlite3$/;
  function list() {
    if (!existsSync(folder)) return [];
    return readdirSync(folder, { withFileTypes: true })
      .flatMap((f) => {
        const match =
          f.isFile() && f.name.startsWith(prefix) && pattern.exec(f.name.slice(prefix.length));
        if (!match) return [];
        return [{ kind: match[1] as Kind, at: Number(match[2]), id: f.name, digest: match[4] }];
      })
      .sort((a, b) => b.at - a.at);
  }
  function capture(db: DatabaseSync, kind: Kind) {
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    const temp = mkdtempSync(join(folder, '.snapshot-'));
    try {
      const path = join(temp, 'data.sqlite3');
      db.prepare('VACUUM INTO ?').run(path);
      const digest = hash(readFileSync(path));
      const id =
        prefix +
        kind +
        '-' +
        Date.now() +
        '-' +
        randomBytes(8).toString('hex') +
        '-' +
        digest +
        '.sqlite3';
      renameSync(path, join(folder, id));
      if (kind === 'startup' || kind === 'write') {
        for (const old of list()
          .filter((s) => s.kind === kind && s.id !== id)
          .slice(keep - 1)) {
          const archive = join(folder, 'archive');
          mkdirSync(archive, { recursive: true, mode: 0o700 });
          const next = join(archive, old.id);
          if (existsSync(next)) throw new Error('Archive conflict');
          renameSync(join(folder, old.id), next);
        }
      }
      return id;
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }
  }
  function candidate(id: string) {
    const entry = list().find((s) => s.id === id);
    if (!entry) throw new Error('Unknown snapshot');
    const temporary = mkdtempSync(join(folder, '.verify-'));
    const clean = () => rmSync(temporary, { recursive: true, force: true });
    try {
      const staged = join(temporary, 'candidate.sqlite3');
      copyFileSync(join(folder, entry.id), staged);
      if (hash(readFileSync(staged)) !== entry.digest)
        throw new Error('Snapshot checksum mismatch');
      const db = new DatabaseSync(staged, { readOnly: true });
      return {
        db,
        close: () => {
          db.close();
          clean();
        },
      };
    } catch (err) {
      clean();
      throw err;
    }
  }
  function attach(db: DatabaseSync) {
    const expected = schema(db);
    function revision() {
      return JSON.stringify(
        db
          .prepare(
            'SELECT total_changes() AS local, data_version AS external FROM pragma_data_version',
          )
          .get(),
      );
    }
    let preview: { id: string; token: string; revision: string; expires: number } | undefined;
    let blocked = false;
    return {
      blocked: () => blocked,
      list: () =>
        list().map(({ id, kind, at }) => ({
          id,
          kind,
          at,
          bytes: statSync(join(folder, id)).size,
        })),
      download(owner: Owner) {
        inspect(db, expected, owner);
        const id = capture(db, 'export');
        return { id, bytes: readFileSync(join(folder, id)) };
      },
      preview(id: string, owner: Owner) {
        preview = undefined;
        const selected = candidate(id);
        try {
          const counts = inspect(selected.db, expected, owner);
          const token = crypto.randomUUID();
          preview = { id, token, revision: revision(), expires: Date.now() + 300000 };
          return { counts, token };
        } finally {
          selected.close();
        }
      },
      async restore(id: string, token: string, owner: Owner) {
        const pending = preview;
        preview = undefined;
        if (
          blocked ||
          !pending ||
          pending.id !== id ||
          pending.token !== token ||
          pending.expires < Date.now() ||
          pending.revision !== revision()
        )
          throw new Error('Stale restore');
        const selected = candidate(id);
        try {
          inspect(selected.db, expected, owner);
          const rollback = capture(db, 'rollback');
          const previous = candidate(rollback);
          try {
            inspect(previous.db, expected, owner);
            if (pending.revision !== revision()) throw new Error('State changed');
            try {
              // SQLite online backup writes the destination in one transaction.
              await copy(selected.db, file);
              inspect(db, expected, owner);
            } catch (error) {
              try {
                await copy(previous.db, file);
                inspect(db, expected, owner);
              } catch {
                blocked = true;
              }
              throw error;
            }
            return { rollback };
          } finally {
            previous.close();
          }
        } finally {
          selected.close();
        }
      },
    };
  }
  return { capture, attach, list };
}
