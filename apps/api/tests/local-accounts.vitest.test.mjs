import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { expect, test } from 'vitest';
import { createApp } from '../src/index.ts';
test('local accounts: owner writes, reversible archive, backed up and atomic openings', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'local-accounts-'));
  const databasePath = join(dir, 'local.sqlite3');
  const store = openLocalLedger({ databasePath, seedDemoWorkspace: true });
  const db = new DatabaseSync(databasePath);
  const app = createApp({ runtime: 'local-node', appEnv: 'development', mockAuth: 'true' }, store);
  const send = (suffix = '', body, key = 'one') =>
    app.request(`http://127.0.0.1:8787/api/v1/private/accounts${suffix}`, {
      method: body ? (suffix ? 'PATCH' : 'POST') : 'GET',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  try {
    const input = { name: 'Fixture', kind: 'asset', currency: 'JPY', openingMinor: '250' };
    const first = await send('', input);
    expect(first.status).toBe(201);
    const account = await first.json();
    const path = `/${account.id}`;
    const folder = join(dir, 'backups');
    const previous = new DatabaseSync(join(folder, readdirSync(folder)[0]), { readOnly: true });
    try {
      expect(previous.prepare('SELECT count(*) n FROM accounts WHERE id=?').get(account.id).n).toBe(
        0,
      );
    } finally {
      previous.close();
    }
    expect(await (await send('', input)).json()).toEqual(account);
    expect((await send('', { ...input, openingMinor: '300' })).status).toBe(409);
    expect((await send('', { ...input, openingMinor: '2.5' })).status).toBe(400);
    expect((await send('', { ...input, workspaceId: 'other' })).status).toBe(400);
    expect((await send('', { ...input, kind: 'expense' })).status).toBe(400);
    expect((await send(path, { archived: true })).status).toBe(409);
    expect((await send(path, { currency: 'CAD' })).status).toBe(400);
    expect((await send('/unknown', { name: 'Other' })).status).toBe(404);
    expect(db.prepare('SELECT side,amount_minor FROM postings ORDER BY side').all()).toEqual([
      { side: 'credit', amount_minor: 250 },
      { side: 'debit', amount_minor: 250 },
    ]);
    const card = await (await send('', { ...input, kind: 'liability' }, 'card')).json();
    expect(db.prepare('SELECT side FROM postings WHERE account_id=?').get(card.id).side).toBe(
      'credit',
    );
    const zero = await (await send('', { ...input, openingMinor: '0' }, 'empty')).json();
    const edit = `/${zero.id}`;
    expect((await send(edit, { name: 'Renamed' })).status).toBe(200);
    expect((await send(edit, { archived: true })).status).toBe(200);
    expect(await (await send('/archived')).json()).toEqual([{ ...zero, name: 'Renamed' }]);
    expect((await (await send()).json()).some((a) => a.id === zero.id)).toBe(false);
    expect((await send(edit, { archived: false })).status).toBe(200);
    expect(await (await send('/archived')).json()).toEqual([]);
    db.exec(
      "CREATE TRIGGER reject_fixture BEFORE INSERT ON postings BEGIN SELECT RAISE(ABORT,'fixture'); END;",
    );
    expect((await send('', { ...input, name: 'Rolled back' }, 'reject')).status).toBe(500);
    expect(db.prepare("SELECT count(*) n FROM accounts WHERE name='Rolled back'").get().n).toBe(0);
    expect(db.prepare('SELECT count(*) n FROM journal_transactions').get().n).toBe(2);
    db.exec("UPDATE memberships SET role='editor'");
    expect((await send(edit, { name: 'Forbidden' })).status).toBe(404);
  } finally {
    db.close();
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
test('archive between import validation and posting rejects the whole batch', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'local-race-'));
  const databasePath = join(folder, 'fixture.sqlite');
  const store = openLocalLedger({ databasePath, seedDemoWorkspace: true });
  const other = openLocalLedger({ databasePath, seedDemoWorkspace: false });
  const db = new DatabaseSync(databasePath);
  try {
    const app = createApp(
      { runtime: 'local-node', appEnv: 'development', mockAuth: 'true' },
      {
        ...store,
        ledger: {
          ...store.ledger,
          async importAtomically(ws, actor, hash, entries) {
            other.accountAdmin.edit(ws, actor, 'demo-checking-cad', { archived: true });
            return store.ledger.importAtomically(ws, actor, hash, entries);
          },
        },
      },
    );
    const post = (route, data) =>
      app.request(`http://127.0.0.1:8787/api/v1/private/imports/csv/${route}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
    const categories = await store.categories.list('synthetic-local-workspace');
    const slug = categories.find((row) => row.flowType === 'expense').slug;
    const request = {
      csv: `Date,Memo,Amount,Currency,Category\n2028-01-02,Synthetic,-10,CAD,${slug}`,
      mapping: { date: 0, description: 1, amount: 2, currency: 3, category: 4 },
      cashAccountId: 'demo-checking-cad',
      incomeAccountId: 'demo-salary-cad',
      expenseAccountId: 'demo-food-cad',
    };
    const { ready, previewHash } = await (await post('preview', request)).json();
    expect(ready).toBe(true);
    expect((await post('commit', { request, previewHash })).status).toBe(409);
    for (const table of ['import_batches', 'journal_transactions', 'postings'])
      expect(db.prepare(`SELECT count(*) n FROM ${table}`).get().n).toBe(0);
  } finally {
    db.close();
    other.close();
    store.close();
    rmSync(folder, { recursive: true, force: true });
  }
});
