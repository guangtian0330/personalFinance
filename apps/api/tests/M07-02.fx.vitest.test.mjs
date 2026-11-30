import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createJournalTransaction, valueNativeMinor } from '@finpath/core';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { expect, test } from 'vitest';
import { createApp } from '../src/index.ts';

const earlier = '2028-01-01';
const latest = '2028-01-02';
const rate = (asOf, rateDecimal) => ({
  baseCurrency: 'JPY',
  quoteCurrency: 'CAD',
  asOf,
  rateDecimal,
  source: 'Synthetic valuation input',
});
test('FX scaling rounds only once in minor units, half away from zero', () => {
  expect(valueNativeMinor(1n, rate(latest, '0.005'))).toBe(1n);
  expect(valueNativeMinor(-1n, rate(latest, '0.005'))).toBe(-1n);
  expect(valueNativeMinor(1n, rate(latest, '0.004999999999999999'))).toBe(0n);
  expect(() => valueNativeMinor(1n, rate(latest, '0'))).toThrow(/positive/);
});

test('dated FX stays scoped, preserves native holdings and isolates FX movement from unknown basis', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'finpath-m07-02-'));
  const file = join(directory, 'ledger.sqlite3');
  const store = openLocalLedger({ databasePath: file, seedDemoWorkspace: true });
  const db = new DatabaseSync(file);
  const ws = 'synthetic-local-workspace';
  const auth = {
    runtime: 'local-node',
    appEnv: 'development',
    nodeEnv: 'development',
    mockAuth: 'true',
  };
  const app = createApp(auth, store);
  const root = 'http://127.0.0.1:8787/api/v1/private';
  const save = (value) =>
    app.request(`${root}/fx-rates`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(value),
    });
  const read = async (query) => {
    const response = await app.request(`${root}/reports/net-worth?${query}`);
    expect(response.status).toBe(200);
    return response.json();
  };
  try {
    const add = db.prepare(
      'INSERT INTO accounts (id,workspace_id,name,account_kind,currency) VALUES (?,?,?,?,?)',
    );
    add.run('jpy', ws, 'Synthetic savings', 'asset', 'JPY');
    add.run('jpy-equity', ws, 'Synthetic equity', 'equity', 'JPY');
    const journal = createJournalTransaction(
      {
        id: 'opening',
        workspaceId: ws,
        actorId: 'synthetic-local-developer',
        kind: 'opening_balance',
        occurredAt: '2028-01-01T12:00:00.000Z',
        description: 'Synthetic opening',
        postings: [
          {
            accountId: 'demo-checking-cad',
            side: 'debit',
            amount: { currency: 'CAD', amountMinor: 10000n },
          },
          {
            accountId: 'demo-opening-equity-cad',
            side: 'credit',
            amount: { currency: 'CAD', amountMinor: 10000n },
          },
          { accountId: 'jpy', side: 'debit', amount: { currency: 'JPY', amountMinor: 100n } },
          {
            accountId: 'jpy-equity',
            side: 'credit',
            amount: { currency: 'JPY', amountMinor: 100n },
          },
        ],
      },
      await store.ledger.listAccounts(ws),
    );
    await store.ledger.createAtomically(journal, 'opening', 'opening');
    const native = await read(`asOf=${latest}`);
    expect(native).not.toHaveProperty('valuation');
    expect(native.totals.map(({ currency, netWorthMinor }) => [currency, netWorthMinor])).toEqual([
      ['CAD', '10000'],
      ['JPY', '100'],
    ]);
    expect((await save(rate(latest, '0'))).status).toBe(422);
    expect((await save(rate(earlier, '0.009'))).status).toBe(201);
    const query = `asOf=${latest}&reportingCurrency=CAD&compareAsOf=${earlier}`;
    expect((await read(query)).valuation).toMatchObject({
      totalMinor: null,
      missingCurrencies: ['JPY'],
      investmentReturnMinor: null,
      comparison: { priorTotalMinor: '10090', fxMovementMinor: null },
    });
    expect((await save(rate(latest, '0.01'))).status).toBe(201);
    expect((await save(rate(latest, '0.01'))).status).toBe(201);
    expect((await save(rate(latest, '0.02'))).status).toBe(409);
    const role = db.prepare(
      "UPDATE memberships SET role = ? WHERE workspace_id = ? AND user_id = 'synthetic-local-developer'",
    );
    role.run('viewer', ws);
    expect((await save(rate(latest, '0.01'))).status).toBe(422);
    expect((await save(rate('2028-01-03', '0.01'))).status).toBe(422);
    role.run('owner', ws);
    const result = await read(query);
    expect(result.totals).toEqual(native.totals);
    expect(result.valuation).toMatchObject({
      totalMinor: '10100',
      investmentReturnMinor: null,
      rows: [
        { currency: 'CAD', convertedMinor: '10000', rate: null },
        {
          currency: 'JPY',
          convertedMinor: '100',
          rate: rate(latest, '0.01'),
        },
      ],
      comparison: {
        priorTotalMinor: '10090',
        fxMovementMinor: '10',
        netWorthMovementMinor: '10',
        unexplainedMovementMinor: '0',
        priorRates: [rate(earlier, '0.009')],
      },
    });
    expect(await store.reports.findFxRates('synthetic-other-tenant', 'CAD', latest)).toEqual([]);
    expect(await read(`asOf=${latest}`)).toEqual(native);
    expect(await read(query)).toEqual(result);
  } finally {
    db.close();
    store.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
