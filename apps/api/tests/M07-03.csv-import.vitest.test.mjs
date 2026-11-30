import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { parseBoundedCsv, spreadsheetSensitiveText } from '@finpath/core';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { expect, test } from 'vitest';
import { createApp } from '../src/index.ts';

test('bounded parser handles commas and quoted fields without accepting malformed boundaries', () => {
  expect(parseBoundedCsv('\ufeffa,b\r\n"x,y","said ""hi"""\r\n')).toEqual([
    ['a', 'b'],
    ['x,y', 'said "hi"'],
  ]);
  expect(() => parseBoundedCsv('a,b\n"truncated,b')).toThrow(/Unclosed/);
  expect(() => parseBoundedCsv(`a\n${Array(17).fill('x').join('\n')}`)).toThrow(/records/);
  expect(spreadsheetSensitiveText('  @synthetic text')).toBe(true);
});

test('CSV preview is redacted and read-only; bad rows and reserve conflicts roll back atomically', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'finpath-m07-03-'));
  const file = join(folder, 'fixture.sqlite3');
  const store = openLocalLedger({ databasePath: file, seedDemoWorkspace: true });
  const other = openLocalLedger({ databasePath: file, seedDemoWorkspace: false });
  const db = new DatabaseSync(file);
  const auth = {
    runtime: 'local-node',
    appEnv: 'development',
    nodeEnv: 'development',
    mockAuth: 'true',
  };
  const app = createApp(auth, store);
  const second = createApp(auth, other);
  const ws = 'synthetic-local-workspace';
  const actor = 'synthetic-local-developer';
  const at = '2028-01-01T12:00:00.000Z';
  const money = (amountMinor) => ({ currency: 'CAD', amountMinor });
  const path = 'http://127.0.0.1:8787/api/v1/private/imports/csv';
  const post = (route, data, handler = app) =>
    handler.request(`${path}/${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  const plan = (lines) => ({
    csv: ['Date,Memo,Amount,Currency,Category,Ref', ...lines].join('\n'),
    mapping: { date: 0, description: 1, amount: 2, currency: 3, category: 4, reference: 5 },
    cashAccountId: 'demo-checking-cad',
    incomeAccountId: 'demo-salary-cad',
    expenseAccountId: 'demo-food-cad',
  });
  const preview = async (request) => {
    const response = await post('preview', request);
    expect(response.status).toBe(200);
    return response.json();
  };
  const journals = () => store.ledger.listTransactions(ws, 30);
  const audit = () => db.prepare('SELECT * FROM import_batches').all();
  try {
    const categories = await store.categories.list(ws);
    const expense = categories.find(({ flowType }) => flowType === 'expense');
    const income = categories.find(({ flowType }) => flowType === 'income');
    const positive = `2028-01-01,"Synthetic, payroll",1000,CAD,${income.slug},a`;
    const negative = `2028-01-02,@synthetic note,-10,CAD,${expense.slug},b`;
    const invalid = plan([positive, negative.replace('-10', '-10.001')]);
    const rejected = await preview(invalid);
    expect(rejected).toMatchObject({ ready: false, proposedPostings: 0 });
    expect(rejected.rows[1].errors).toContain('AMOUNT');
    expect(
      (await post('commit', { request: invalid, previewHash: rejected.previewHash })).status,
    ).toBe(422);
    expect((await journals()).items).toEqual([]);
    expect(audit()).toEqual([]);

    const request = plan([positive, negative, negative]);
    const report = await preview(request);
    expect(report.rows.map(({ status }) => status)).toEqual(['ready', 'ready', 'duplicate']);
    expect(report.rows[1].spreadsheetSensitive).toBe(true);
    expect(JSON.stringify(report)).not.toContain('synthetic note');
    expect((await journals()).items).toEqual([]);
    expect(audit()).toEqual([]);
    expect((await post('preview', { ...request, cashAccountId: 'foreign-account' })).status).toBe(
      200,
    );
    expect(
      (await preview({ ...request, cashAccountId: 'foreign-account' })).rows[0].errors,
    ).toContain('ACCOUNT');
    const confirmations = await Promise.all(
      [app, second].map((handler) =>
        post('commit', { request, previewHash: report.previewHash }, handler),
      ),
    );
    expect(confirmations.map(({ status }) => status)).toEqual([200, 200]);
    const results = await Promise.all(confirmations.map((response) => response.json()));
    expect(results.map(({ committed }) => committed).sort()).toEqual([0, 2]);
    expect((await journals()).items).toHaveLength(2);
    expect(audit()).toHaveLength(1);
    const again = await preview(request);
    expect(again.previewHash).toBe(report.previewHash);
    expect(again.rows.every(({ status }) => status === 'duplicate')).toBe(true);
    expect((await journals()).items.map(({ description }) => description)).toContain(
      '@synthetic note',
    );

    await store.goals.create(
      ws,
      actor,
      {
        id: 'reserve',
        title: 'Synthetic reserve',
        goalType: 'simple',
        target: money(90000n),
        deadline: null,
        components: [],
      },
      at,
    );
    await store.goals.transition(ws, actor, 'reserve', 1, 'queued', 'Fixture', at);
    await store.goals.transition(ws, actor, 'reserve', 2, 'active', 'Fixture', at);
    await store.reservations.commit(ws, actor, {
      groupId: 'reserve',
      accountId: 'demo-checking-cad',
      goalId: 'reserve',
      action: 'reserve',
      amount: money(90000n),
      at,
    });
    const role = db.prepare(
      'UPDATE memberships SET role = ? WHERE workspace_id = ? AND user_id = ?',
    );
    role.run('viewer', ws, actor);
    expect((await post('commit', { request, previewHash: again.previewHash })).status).toBe(422);
    const newRequest = plan([positive.replace(',a', ',new')]);
    const newReport = await preview(newRequest);
    expect(
      (await post('commit', { request: newRequest, previewHash: newReport.previewHash })).status,
    ).toBe(422);
    role.run('owner', ws, actor);
    const before = await journals();
    const conflicting = plan([
      `2028-01-03,Synthetic small,-5,CAD,${expense.slug},c`,
      `2028-01-04,Synthetic excessive,-100,CAD,${expense.slug},d`,
    ]);
    const proposed = await preview(conflicting);
    const blocked = await post('commit', {
      request: conflicting,
      previewHash: proposed.previewHash,
    });
    expect(blocked.status).toBe(409);
    expect((await blocked.json()).error.code).toBe('RESERVATION_SHORTFALL');
    expect(await journals()).toEqual(before);
    expect(audit()).toHaveLength(1);
    expect((await post('preview', request, createApp(undefined, store))).status).toBe(401);
  } finally {
    db.close();
    other.close();
    store.close();
    rmSync(folder, { recursive: true, force: true });
  }
});
