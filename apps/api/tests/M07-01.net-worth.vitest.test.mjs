import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  createJournalTransaction,
  createLoanPaymentTransaction,
  nativeNetWorth,
} from '@finpath/core';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { expect, test } from 'vitest';
import { createApp } from '../src/index.ts';

test('native report preserves exact signed balances and never combines currencies', () => {
  const rows = [
    {
      accountId: 'checking',
      name: 'Synthetic cash',
      kind: 'asset',
      currency: 'CAD',
      side: 'credit',
      amountMinor: 1000n,
    },
    {
      accountId: 'empty',
      name: 'Synthetic empty',
      kind: 'asset',
      currency: 'CAD',
      side: 'debit',
      amountMinor: 0n,
    },
    {
      accountId: 'jpy',
      name: 'Synthetic JPY',
      kind: 'asset',
      currency: 'JPY',
      side: 'debit',
      amountMinor: 9007199254740993n,
    },
  ];
  expect(
    nativeNetWorth(rows).totals.map(({ currency, netWorthMinor }) => [currency, netWorthMinor]),
  ).toEqual([
    ['CAD', -1000n],
    ['JPY', 9007199254740993n],
  ]);
});

test('historical report reconciles local cutoff, archived balances and interest only', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'finpath-m07-01-'));
  const file = join(folder, 'fixture.sqlite3');
  const store = openLocalLedger({ databasePath: file, seedDemoWorkspace: true });
  const db = new DatabaseSync(file);
  const auth = {
    runtime: 'local-node',
    appEnv: 'development',
    nodeEnv: 'development',
    mockAuth: 'true',
  };
  const app = createApp(auth, store);
  const ws = 'synthetic-local-workspace';
  const actor = 'synthetic-local-developer';
  const endpoint = 'http://127.0.0.1:8787/api/v1/private/reports/net-worth';
  const money = (amountMinor, currency = 'CAD') => ({ currency, amountMinor });
  const journal = (id, occurredAt) => ({
    id,
    occurredAt,
    workspaceId: ws,
    actorId: actor,
    description: 'Synthetic report fixture',
  });
  async function report(date) {
    const result = await app.request(`${endpoint}?asOf=${date}`);
    expect(result.status).toBe(200);
    return result.json();
  }
  try {
    const add = db.prepare(
      'INSERT INTO accounts (id,workspace_id,name,account_kind,currency) VALUES (?,?,?,?,?)',
    );
    add.run('loan', ws, 'Synthetic loan', 'liability', 'CAD');
    add.run('yen', ws, 'Synthetic yen', 'asset', 'JPY');
    add.run('yen-equity', ws, 'Synthetic equity', 'equity', 'JPY');
    const accounts = await store.ledger.listAccounts(ws);
    const open = createJournalTransaction(
      {
        ...journal('opening', '2028-01-02T04:59:59.9999Z'),
        kind: 'opening_balance',
        postings: [
          { accountId: 'demo-checking-cad', side: 'debit', amount: money(100000n) },
          { accountId: 'loan', side: 'credit', amount: money(40000n) },
          { accountId: 'demo-opening-equity-cad', side: 'credit', amount: money(60000n) },
          { accountId: 'yen', side: 'debit', amount: money(100n, 'JPY') },
          { accountId: 'yen-equity', side: 'credit', amount: money(100n, 'JPY') },
        ],
      },
      accounts,
    );
    await store.ledger.createAtomically(open, 'opening', 'opening');
    const payment = createLoanPaymentTransaction(
      {
        ...journal('payment', '2028-01-02T05:00:00.0000Z'),
        cashAccountId: 'demo-checking-cad',
        liabilityAccountId: 'loan',
        interestAccountId: 'demo-food-cad',
        principal: money(20000n),
        interest: money(5000n),
      },
      accounts,
    );
    await store.ledger.createAtomically(payment, 'payment', 'payment');
    db.prepare('UPDATE accounts SET archived_at = ? WHERE workspace_id = ? AND id = ?').run(
      '2028-02-01T12:00:00.000Z',
      ws,
      'loan',
    );
    const first = await report('2028-01-01');
    expect(first).toMatchObject({
      asOf: '2028-01-01',
      timezone: 'America/Toronto',
      totals: [
        {
          currency: 'CAD',
          assetsMinor: '100000',
          liabilitiesMinor: '40000',
          netWorthMinor: '60000',
          recognizedExpenseMinor: '0',
        },
        {
          currency: 'JPY',
          assetsMinor: '100',
          liabilitiesMinor: '0',
          netWorthMinor: '100',
          recognizedExpenseMinor: '0',
        },
      ],
    });
    const final = await report('2028-01-02');
    expect(final.totals[0]).toMatchObject({
      assetsMinor: '75000',
      liabilitiesMinor: '20000',
      netWorthMinor: '55000',
      recognizedExpenseMinor: '5000',
    });
    expect(final.accounts).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: 'loan', balanceMinor: '20000' })]),
    );
    expect(await report('2028-01-01')).toEqual(first);
    expect(await report('2028-01-02')).toEqual(final);
    expect((await app.request(`${endpoint}?asOf=2028-01-01&asOf=2028-01-02`)).status).toBe(400);
    const minuteOnly = createJournalTransaction(
      {
        ...journal('minute-only', '2028-01-02T05:00Z'),
        kind: 'opening_balance',
        postings: [
          { accountId: 'demo-checking-cad', side: 'debit', amount: money(1n) },
          { accountId: 'demo-opening-equity-cad', side: 'credit', amount: money(1n) },
        ],
      },
      accounts,
    );
    await store.ledger.createAtomically(minuteOnly, 'minute-only', 'minute-only');
    const throughSecond = nativeNetWorth(
      await store.reports.nativeMovements(ws, '2028-01-02T05:00:28.000Z'),
    );
    expect(throughSecond.totals[0].assetsMinor).toBe(75001n);
    db.prepare('UPDATE workspaces SET timezone = ? WHERE id = ?').run('Pacific/Apia', ws);
    expect((await app.request(`${endpoint}?asOf=2011-12-29`)).status).toBe(200);
    expect((await app.request(`${endpoint}?asOf=2011-12-30`)).status).toBe(422);
    expect((await createApp(undefined, store).request(`${endpoint}?asOf=2028-01-01`)).status).toBe(
      401,
    );
  } finally {
    db.close();
    store.close();
    rmSync(folder, { recursive: true, force: true });
  }
});
