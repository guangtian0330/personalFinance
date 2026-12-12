import { createHash } from 'node:crypto';
import {
  constants,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync, backup } from 'node:sqlite';
import { test, expect } from 'vitest';
import { openLocalLedger } from '../../packages/persistence/dist/local-sqlite.js';
import { createJournalTransaction } from '../../packages/core/dist/index.js';

const hash = (data) => createHash('sha256').update(data).digest('hex');
const fileHash = (path) => hash(readFileSync(path));
function inventory(path, expectedWorkspace) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    expect(db.prepare('PRAGMA integrity_check').get().integrity_check).toBe('ok');
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    expect(db.prepare('SELECT id FROM workspaces').all()).toEqual([{ id: expectedWorkspace }]);
    const schema = db
      .prepare(
        "SELECT type,name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name",
      )
      .all();
    const tables = {};
    for (const { type, name } of schema) {
      if (type !== 'table') continue;
      if (!/^[a-z_]+$/.test(name)) throw new Error('Unexpected table');
      const statement = db.prepare(`SELECT * FROM "${name}"`);
      statement.setReadBigInts(true);
      const rows = statement
        .all()
        .map((r) =>
          JSON.stringify(r, (_, v) => (typeof v === 'bigint' ? { integer: String(v) } : v)),
        )
        .sort();
      tables[name] = { count: rows.length, digest: hash(JSON.stringify(rows)) };
    }
    const sums = db
      .prepare(
        'SELECT currency,side,sum(amount_minor) total FROM postings GROUP BY currency,side ORDER BY currency,side',
      )
      .all();
    return { schema: hash(JSON.stringify(schema)), tables, sums };
  } finally {
    db.close();
  }
}

function restore(archive, manifest, dir, expectedWorkspace, interrupt = false) {
  if (fileHash(archive) !== manifest.sha) throw new Error('Archive checksum mismatch');
  mkdirSync(dir);
  const path = join(dir, 'candidate.sqlite');
  copyFileSync(archive, path, constants.COPYFILE_EXCL);
  if (interrupt) throw new Error('Interrupted before acceptance');
  expect(fileHash(path)).toBe(manifest.sha);
  const actual = inventory(path, expectedWorkspace);
  expect(actual).toEqual(manifest.inventory);
  writeFileSync(join(dir, 'verified'), manifest.sha, { flag: 'wx' });
  return path;
}

const workspace = 'synthetic-local-workspace';
const actor = 'synthetic-local-developer';
const at = '2028-02-01T12:00:00.000Z';

const money = (amountMinor) => ({ currency: 'CAD', amountMinor });
test('M09-04 recover synthetic full database to a fresh destination only', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'finpath-drill-'));
  const sourcePath = join(dir, 'source.sqlite'),
    archive = join(dir, 'snapshot.sqlite');
  try {
    const source = openLocalLedger({ databasePath: sourcePath, seedDemoWorkspace: true });
    try {
      const categories = await source.categories.list(workspace);
      const category = categories.find((row) => row.flowType === 'expense');
      const opening = createJournalTransaction(
        {
          id: 'opening',
          workspaceId: workspace,
          actorId: actor,
          kind: 'opening_balance',
          occurredAt: at,
          description: '  @synthetic transaction',
          postings: [
            { accountId: 'demo-checking-cad', side: 'debit', amount: money(12000n) },
            { accountId: 'demo-opening-equity-cad', side: 'credit', amount: money(12000n) },
          ],
        },
        await source.ledger.listAccounts(workspace),
      );
      await source.ledger.createAtomically(opening, 'fixture-entry', 'synthetic-hash');
      await source.budgets.createDraft(workspace, actor, 'budget', {
        periodType: 'monthly',
        periodStart: '2028-02-01',
        periodEnd: '2028-03-01',
        currency: 'CAD',
        lines: [{ categoryId: category.id, planned: money(18000n) }],
      });
      await source.budgets.activate(workspace, 'budget', 1, at);
      await source.goals.create(
        workspace,
        actor,
        {
          id: 'goal',
          title: 'Synthetic goal',
          goalType: 'simple',
          target: money(5000n),
          deadline: null,
          components: [],
        },
        at,
      );
      await source.goals.transition(workspace, actor, 'goal', 1, 'queued', 'Synthetic', at);
      await source.goals.transition(workspace, actor, 'goal', 2, 'active', 'Synthetic', at);
      await source.reservations.commit(workspace, actor, {
        groupId: 'reserve',
        accountId: 'demo-checking-cad',
        goalId: 'goal',
        action: 'reserve',
        amount: money(5000n),
        at,
      });

      source.setDeletionRequest(workspace, actor, 'cancelled');
    } finally {
      source.close();
    }
    const original = fileHash(sourcePath);
    const expected = inventory(sourcePath, workspace);
    const db = new DatabaseSync(sourcePath, { readOnly: true });
    try {
      await backup(db, archive);
    } finally {
      db.close();
    }
    const manifest = { sha: fileHash(archive), inventory: expected };
    const bytes = readFileSync(archive);
    for (const mode of ['truncated', 'corrupt']) {
      const bad = join(dir, `${mode}.sqlite`);
      const data = Buffer.from(bytes);
      data[0] ^= 1;
      writeFileSync(bad, mode === 'truncated' ? bytes.subarray(0, bytes.length / 2) : data);
      expect(() => restore(bad, manifest, join(dir, mode), workspace)).toThrow(/checksum/);
    }
    for (const mode of ['foreign', 'interrupted']) {
      const target = join(dir, mode);
      expect(() =>
        restore(
          archive,
          manifest,
          target,
          mode === 'foreign' ? 'other' : workspace,
          mode === 'interrupted',
        ),
      ).toThrow();
      expect(existsSync(join(target, 'verified'))).toBe(false);
      expect(() => restore(archive, manifest, target, workspace)).toThrow(/EEXIST/);
    }
    const target = join(dir, 'fresh');
    const start = performance.now();
    const recovered = restore(archive, manifest, target, workspace);
    const elapsedMs = performance.now() - start;
    const store = openLocalLedger({ databasePath: recovered, seedDemoWorkspace: false });
    try {
      expect(await store.reservations.available(workspace, 'demo-checking-cad')).toBe(7000n);
      expect((await store.goals.get(workspace, 'goal')).state).toBe('active');
    } finally {
      store.close();
    }
    expect(inventory(recovered, workspace)).toEqual(expected);
    expect(expected.sums).toEqual([
      { currency: 'CAD', side: 'credit', total: 12000 },
      { currency: 'CAD', side: 'debit', total: 12000 },
    ]);
    expect(fileHash(sourcePath)).toBe(original);
    expect(fileHash(archive)).toBe(manifest.sha);
    console.log(
      'RECOVERY',
      JSON.stringify({
        elapsedMs,
        bytes: bytes.length,
        counts: Object.fromEntries(
          Object.entries(expected.tables).map(([name, t]) => [name, t.count]),
        ),
      }),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
