import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createCardSettlementTransaction,
  createExpenseRefundTransaction,
  createJournalTransaction,
  createReversalTransaction,
  getAccountBalance,
} from '@finpath/core';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { expect, it } from 'vitest';
import { createApp } from '../src/index.ts';

const workspaceId = 'synthetic-local-workspace';
const actorId = 'synthetic-local-developer';
const checking = 'demo-checking-cad';
const savings = 'demo-savings-cad';
const card = 'demo-card-cad';
const equity = 'demo-opening-equity-cad';
const expense = 'demo-food-cad';
const food = 'default:expense:food';
const groceries = 'default:expense:groceries';
const origin = 'http://127.0.0.1:8787/api/v1/private';
const auth = {
  runtime: 'local-node',
  appEnv: 'development',
  nodeEnv: 'development',
  mockAuth: 'true',
};
const january = ['2028-01-01', '2028-02-01'];
const february = ['2028-02-01', '2028-03-01'];
const year = ['2028-01-01', '2029-01-01'];

function money(amountMinor) {
  return { amountMinor, currency: 'CAD' };
}

function entry(id, occurredAt) {
  return { id, workspaceId, actorId, occurredAt, description: `Synthetic ${id}` };
}

function posting(accountId, side, amountMinor) {
  return { accountId, side, amount: money(amountMinor) };
}

it('M02-05 reconciles IT-001 monthly and annual budgets with the reopened SQLite journal', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'finpath-m02-05-'));
  const databasePath = join(directory, 'reconciliation.sqlite3');
  let store = openLocalLedger({ databasePath, seedDemoWorkspace: true });
  let app = createApp(auth, store);
  const accounts = await store.ledger.listAccounts(workspaceId);

  async function write(transaction) {
    await store.ledger.createAtomically(transaction, transaction.id, transaction.id);
  }

  async function post(url, payload, idempotencyKey) {
    return app.request(`${origin}${url}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      },
      body: JSON.stringify(payload),
    });
  }

  async function createBudget(periodType, [periodStart, periodEnd], targets) {
    const response = await post('/budgets', {
      periodType,
      periodStart,
      periodEnd,
      currency: 'CAD',
      lines: targets.map(([categoryId, amount]) => ({ categoryId, planned: money(amount) })),
    });
    expect(response.status).toBe(201);
    const draft = await response.json();
    const activated = await post(`/budgets/${draft.id}/activate`, {
      expectedVersion: draft.revision,
    });
    expect(activated.status).toBe(200);
    return activated.json();
  }

  async function report(id) {
    const response = await app.request(`${origin}/budgets/${id}/variance?includeTransactions=true`);
    expect(response.status).toBe(200);
    return response.json();
  }

  async function purchase(id, amount, occurredAt) {
    const input = {
      kind: 'expense',
      occurredAt,
      description: `Synthetic ${id}`,
      amount: money(amount),
      paymentAccountId: checking,
      expenseAccountId: expense,
      categoryId: groceries,
    };
    const response = await post('/transactions', input, id);
    expect(response.status).toBe(201);
    const saved = await response.json();
    expect(await (await post('/transactions', input, id)).json()).toEqual(saved);
    return store.ledger.getTransaction(workspaceId, saved.id);
  }

  async function refund(id, amount, occurredAt, originalExpense, priorTransactions = []) {
    const transaction = createExpenseRefundTransaction(
      {
        ...entry(id, occurredAt),
        amount: money(amount),
        originalExpense,
        expenseAccountId: expense,
        refundAccountId: checking,
        priorTransactions,
      },
      accounts,
    );
    await write(transaction);
    return transaction;
  }

  try {
    await store.categories.list(workspaceId);
    // CAD 10,000 cash and CAD 100 prior card debt, offset by CAD 9,900 equity.
    await write(
      createJournalTransaction(
        {
          ...entry('opening', '2028-01-01T05:00:00Z'),
          kind: 'opening_balance',
          postings: [
            posting(checking, 'debit', 1000000n),
            posting(card, 'credit', 10000n),
            posting(equity, 'credit', 990000n),
          ],
        },
        accounts,
      ),
    );
    const annual = await createBudget('annual', year, [[food, '600000']]);
    const firstJan = await createBudget('monthly', january, [[food, '50000']]);
    const feb = await createBudget('monthly', february, [[food, '50000']]);
    const duplicate = await post('/budgets', {
      periodType: 'monthly',
      periodStart: january[0],
      periodEnd: january[1],
      currency: 'CAD',
      lines: firstJan.lines.concat(firstJan.lines),
    });
    expect(duplicate.status).toBe(422);

    const groceriesPurchase = await purchase('groceries', '30000', '2028-01-31T22:00:00Z');
    const sameMonthRefund = await refund(
      'jan-refund',
      3000n,
      '2028-02-01T04:59:59.999Z',
      groceriesPurchase,
    );
    const transfer = await post(
      '/transactions',
      {
        kind: 'transfer',
        occurredAt: '2028-01-20T16:00:00Z',
        description: 'Synthetic transfer',
        amount: money('200000'),
        fromAccountId: checking,
        toAccountId: savings,
      },
      'transfer',
    );
    expect(transfer.status).toBe(201);
    await write(
      createCardSettlementTransaction(
        {
          ...entry('settlement', '2028-01-25T16:00:00Z'),
          amount: money(10000n),
          cardAccountId: card,
          cashAccountId: checking,
        },
        accounts,
      ),
    );

    const janBefore = await report(firstJan.id);
    expect(janBefore.lines).toEqual([
      {
        categoryId: food,
        plannedMinor: '50000',
        actualMinor: '27000',
        varianceMinor: '-23000',
        transactionIds: [groceriesPurchase.id, sameMonthRefund.id].sort(),
      },
    ]);
    let history = (await store.ledger.listTransactions(workspaceId, 100)).items;
    let postings = history.flatMap((transaction) => transaction.postings);
    const balance = (id) =>
      getAccountBalance(
        accounts.find((account) => account.id === id),
        postings,
      ).amountMinor;
    expect([balance(checking), balance(savings), balance(card)]).toEqual([763000n, 200000n, 0n]);
    expect(balance(checking) + balance(savings) - balance(card)).toBe(963000n);

    await refund('feb-refund', 2000n, '2028-02-01T05:00:00Z', groceriesPurchase, [sameMonthRefund]);
    expect(await report(firstJan.id)).toEqual(janBefore);
    expect((await report(feb.id)).lines[0].actualMinor).toBe('-2000');

    // An entry recorded after the February refund carries a January occurrence date.
    const backdated = await purchase('backdated', '1000', '2028-01-29T16:00:00Z');
    expect((await report(firstJan.id)).lines[0].actualMinor).toBe('28000');
    const { reversal } = createReversalTransaction(
      {
        ...entry('correct-backdated', '2028-01-30T16:00:00Z'),
        original: backdated,
        priorTransactions: [backdated],
      },
      accounts,
    );
    await write(reversal);
    expect((await report(firstJan.id)).lines[0].actualMinor).toBe('27000');

    const secondJan = await createBudget('monthly', january, [
      [food, '50000'],
      [groceries, '25000'],
    ]);
    const secondJanReport = await report(secondJan.id);
    expect(
      secondJanReport.lines.map(({ categoryId, plannedMinor, actualMinor }) => [
        categoryId,
        plannedMinor,
        actualMinor,
      ]),
    ).toEqual([
      [food, '50000', '0'],
      [groceries, '25000', '27000'],
    ]);
    expect((await report(annual.id)).lines[0]).toMatchObject({
      plannedMinor: '600000',
      actualMinor: '25000',
    });

    store.close();
    store = openLocalLedger({ databasePath, seedDemoWorkspace: false });
    app = createApp(auth, store);
    expect(await report(secondJan.id)).toEqual(secondJanReport);
    const response = await app.request(`${origin}/budgets`);
    const versions = await response.json();
    expect(versions.find(({ id }) => id === firstJan.id)).toEqual({
      ...firstJan,
      state: 'superseded',
    });
    expect(versions.find(({ id }) => id === annual.id)).toEqual(annual);
    history = (await store.ledger.listTransactions(workspaceId, 100)).items;
    postings = history.flatMap((transaction) => transaction.postings);
    for (const transaction of history) {
      const byCurrency = new Map();
      for (const { currency, side, amountMinor } of transaction.postings) {
        byCurrency.set(
          currency,
          (byCurrency.get(currency) ?? 0n) + (side === 'debit' ? amountMinor : -amountMinor),
        );
      }
      expect([...byCurrency.values()]).toEqual([0n]);
    }
    expect(history).toHaveLength(8);
    expect(balance(checking) + balance(savings) - balance(card)).toBe(965000n);
  } finally {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
