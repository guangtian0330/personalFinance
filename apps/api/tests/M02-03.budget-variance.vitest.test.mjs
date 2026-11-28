import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  createExpenseRefundTransaction,
  createJournalTransaction,
  createReversalTransaction,
} from '@finpath/core';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/index.ts';

const workspaceId = 'synthetic-local-workspace';
const actorId = 'synthetic-local-developer';
const food = 'default:expense:food';
const groceries = 'default:expense:groceries';
const expenseAccountId = 'demo-food-cad';
const cash = 'demo-checking-cad';
const card = 'demo-card-cad';
const auth = {
  runtime: 'local-node',
  appEnv: 'development',
  nodeEnv: 'development',
  mockAuth: 'true',
};
const base = 'http://127.0.0.1:8787/api/v1/private';
const january = ['2028-01-01', '2028-02-01'];
const february = ['2028-02-01', '2028-03-01'];

function journalInput(id, occurredAt) {
  return { id, workspaceId, actorId, occurredAt, description: `Synthetic ${id}` };
}

function money(amountMinor) {
  return { amountMinor, currency: 'CAD' };
}

describe('M02-03 journal-backed variance', () => {
  let directory;
  let path;
  let store;
  let app;

  beforeEach(async () => {
    directory = mkdtempSync(join(tmpdir(), 'finpath-m02-03-'));
    path = join(directory, 'test.sqlite3');
    store = openLocalLedger({ databasePath: path, seedDemoWorkspace: true });
    await store.categories.list(workspaceId);
    app = createApp(auth, store);
  });

  afterEach(() => {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  });

  async function budget(id, [periodStart, periodEnd], targets) {
    await store.budgets.createDraft(workspaceId, actorId, id, {
      periodType: 'monthly',
      periodStart,
      periodEnd,
      currency: 'CAD',
      lines: targets.map(([categoryId, amount]) => ({ categoryId, planned: money(amount) })),
    });
  }

  async function submit(id, input) {
    const response = await app.request(`${base}/transactions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': id },
      body: JSON.stringify(input),
    });
    expect(response.status).toBe(201);
    const { id: transactionId } = await response.json();
    return store.ledger.getTransaction(workspaceId, transactionId);
  }

  function expense(id, occurredAt, amountMinor, categoryId = groceries, paymentAccountId = cash) {
    return submit(id, {
      kind: 'expense',
      description: `Synthetic ${id}`,
      occurredAt,
      amount: money(amountMinor),
      categoryId,
      paymentAccountId,
      expenseAccountId,
    });
  }

  async function refund(id, occurredAt, amount, originalExpense, priorTransactions = []) {
    const accounts = await store.ledger.listAccounts(workspaceId);
    const refund = createExpenseRefundTransaction(
      {
        ...journalInput(id, occurredAt),
        amount: money(amount),
        originalExpense,
        expenseAccountId,
        refundAccountId: cash,
        priorTransactions,
      },
      accounts,
    );
    await store.ledger.createAtomically(refund, id, id);
    return refund;
  }

  async function report(id) {
    const response = await app.request(`${base}/budgets/${id}/variance`);
    expect(response.status).toBe(200);
    return response.json();
  }

  it('returns 700 planned, 720 actual and +20 variance with a refund, transfer and card settlement', async () => {
    await budget('january', january, [[food, 70000n]]);
    const purchase = await expense('purchase', '2028-01-15T15:00:00Z', '77000', groceries, card);
    await refund('refund', '2028-01-17T15:00:00Z', 5000n, purchase);
    await submit('transfer', {
      kind: 'transfer',
      occurredAt: '2028-01-18T15:00:00Z',
      description: 'Synthetic transfer',
      amount: money('10000'),
      fromAccountId: cash,
      toAccountId: 'demo-savings-cad',
    });
    const accounts = await store.ledger.listAccounts(workspaceId);
    const settlement = createJournalTransaction(
      {
        ...journalInput('settlement', '2028-01-20T15:00:00Z'),
        kind: 'card_settlement',
        postings: [
          { accountId: card, side: 'debit', amount: money(20000n) },
          { accountId: cash, side: 'credit', amount: money(20000n) },
        ],
      },
      accounts,
    );
    await store.ledger.createAtomically(settlement, 'settlement', 'settlement');
    expect(await report('january')).toEqual({
      periodType: 'monthly',
      periodStart: january[0],
      periodEnd: january[1],
      currency: 'CAD',
      lines: [
        { categoryId: food, plannedMinor: '70000', actualMinor: '72000', varianceMinor: '2000' },
      ],
    });
  });

  it('uses Toronto month boundaries and preserves the prior month after a later refund', async () => {
    await budget('jan', january, [
      [food, 0n],
      [groceries, 10000n],
    ]);
    await budget('feb', february, [
      [food, 0n],
      [groceries, 0n],
    ]);
    const purchase = await expense('late-january', '2028-02-01T04:59:59.999Z', '10000');
    const before = await report('jan');
    await refund('early-february', '2028-02-01T05:00:00Z', 5000n, purchase);
    expect(await report('jan')).toEqual(before);
    expect(before.lines).toEqual([
      { categoryId: food, plannedMinor: '0', actualMinor: '0', varianceMinor: '0' },
      { categoryId: groceries, plannedMinor: '10000', actualMinor: '10000', varianceMinor: '0' },
    ]);
    expect((await report('feb')).lines).toEqual([
      { categoryId: food, plannedMinor: '0', actualMinor: '0', varianceMinor: '0' },
      { categoryId: groceries, plannedMinor: '0', actualMinor: '-5000', varianceMinor: '-5000' },
    ]);
  });

  it('resolves a refund reversal without moving the earlier expense', async () => {
    await budget('jan', january, [[food, 10000n]]);
    await budget('feb', february, [[food, 0n]]);
    const purchase = await expense('purchase', '2028-01-31T12:00:00Z', '10000');
    const linkedRefund = await refund('refund', '2028-02-01T12:00:00Z', 5000n, purchase);
    expect((await report('feb')).lines[0].actualMinor).toBe('-5000');
    const accounts = await store.ledger.listAccounts(workspaceId);
    const { reversal } = createReversalTransaction(
      {
        ...journalInput('refund-reversal', '2028-02-02T12:00:00Z'),
        original: linkedRefund,
        priorTransactions: [purchase, linkedRefund],
      },
      accounts,
    );
    await store.ledger.createAtomically(reversal, 'refund-reversal', 'refund-reversal');
    expect((await report('jan')).lines[0].actualMinor).toBe('10000');
    expect((await report('feb')).lines[0].actualMinor).toBe('0');
  });

  it('keeps the report scoped to the authenticated workspace and budget currency', async () => {
    await budget('local', january, [[food, 0n]]);
    const native = new DatabaseSync(path);
    try {
      native.exec(`
        INSERT INTO workspaces (id, name, reporting_currency, timezone, created_by)
          VALUES ('fixture-foreign', 'Synthetic foreign', 'CAD', 'UTC', 'synthetic-local-developer');
        INSERT INTO accounts (workspace_id, id, name, account_kind, currency)
          VALUES ('synthetic-local-workspace', 'fixture-jpy', 'Synthetic JPY', 'asset', 'JPY'),
                 ('synthetic-local-workspace', 'fixture-jpy-expense', 'Synthetic JPY expense', 'expense', 'JPY');
      `);
    } finally {
      native.close();
    }
    await store.budgets.createDraft('fixture-foreign', actorId, 'foreign-report', {
      periodType: 'monthly',
      periodStart: january[0],
      periodEnd: january[1],
      currency: 'CAD',
      lines: [],
    });
    await submit('yen', {
      kind: 'expense',
      occurredAt: '2028-01-02T15:00:00Z',
      description: 'Synthetic yen expense',
      amount: { amountMinor: '900', currency: 'JPY' },
      expenseAccountId: 'fixture-jpy-expense',
      paymentAccountId: 'fixture-jpy',
      categoryId: food,
    });
    expect((await app.request(`${base}/budgets/foreign-report/variance`)).status).toBe(404);
    expect(
      (await app.request(`${base}/budgets/local/variance?workspaceId=fixture-foreign`)).status,
    ).toBe(400);
    const anonymous = createApp({ runtime: 'deployed' }, store);
    expect((await anonymous.request(`${base}/budgets/local/variance`)).status).toBe(401);
    expect((await report('local')).lines[0].actualMinor).toBe('0');
  });
});
