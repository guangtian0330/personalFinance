import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { expect, test } from 'vitest';
import { createApp } from '../src/index.ts';
test('local corrections preserve periods, serialize refunds and never double-count settlement', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'local-corrections-'));
  const databasePath = join(folder, 'fixture.sqlite');
  const store = openLocalLedger({ databasePath, seedDemoWorkspace: true });
  const db = new DatabaseSync(databasePath);
  try {
    const app = createApp(
      { runtime: 'local-node', appEnv: 'development', mockAuth: 'true' },
      store,
    );
    const root = 'http://127.0.0.1:8787/api/v1/private';
    const post = (path, body, key = crypto.randomUUID()) =>
      app.request(root + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
        body: JSON.stringify(body),
      });
    const card = 'demo-card-cad';
    const cash = 'demo-checking-cad';
    const money = (amountMinor) => ({ amountMinor, currency: 'CAD' });
    const occurredAt = '2028-02-12T12:00:00Z';
    await store.categories.list('synthetic-local-workspace');
    const budgets = [];
    for (const [periodStart, periodEnd] of [
      ['2028-01-01', '2028-02-01'],
      ['2028-02-01', '2028-03-01'],
    ]) {
      const draft = await (
        await post('/budgets', {
          periodType: 'monthly',
          periodStart,
          periodEnd,
          currency: 'CAD',
          lines: [{ categoryId: 'default:expense:food', planned: money('15000') }],
        })
      ).json();
      expect(
        (await post(`/budgets/${draft.id}/activate`, { expectedVersion: draft.revision })).status,
      ).toBe(200);
      budgets.push(draft.id);
    }
    const purchase = await (
      await post('/transactions', {
        kind: 'expense',
        occurredAt: '2028-01-10T12:00:00Z',
        description: 'Synthetic',
        amount: money('10000'),
        expenseAccountId: 'demo-food-cad',
        paymentAccountId: card,
        categoryId: 'default:expense:groceries',
      })
    ).json();
    const path = `/transactions/${purchase.id}`;
    const refund = {
      amount: money('5000'),
      refundAccountId: card,
      occurredAt,
      description: 'Return',
    };
    expect((await post('/transactions/foreign/refund', refund)).status).toBe(404);
    const result = await post(`${path}/refund`, refund, 'first');
    expect(result.status).toBe(201);
    const first = await result.json();
    expect(await (await post(`${path}/refund`, refund, 'first')).json()).toEqual(first);
    const reverse = { occurredAt, reason: 'Synthetic correction', expectedVersion: 1 };
    expect((await post(`${path}/reverse`, reverse)).status).toBe(422);
    const settlement = {
      occurredAt,
      description: 'Payment',
      amount: money('5000'),
      cashAccountId: cash,
      cardAccountId: card,
    };
    const payment = await post('/transactions/card-settlement', settlement);
    expect(payment.status).toBe(201);
    expect((await post('/transactions/card-settlement', settlement)).status).toBe(422);
    const variance = async (id) =>
      (await (await app.request(`${root}/budgets/${id}/variance`)).json()).lines[0].actualMinor;
    expect(await variance(budgets[0])).toBe('10000');
    expect(await variance(budgets[1])).toBe('-5000');
    const url = `/transactions/${(await payment.json()).id}/reverse`;
    expect((await post(url, reverse)).status).toBe(201);
    expect((await post(url, reverse)).status).toBe(422);
    const race = await Promise.all([
      post(`${path}/refund`, refund),
      post(`${path}/refund`, refund),
    ]);
    expect(race.filter((r) => r.status === 201)).toHaveLength(1);
    expect([409, 422]).toContain(race.find((r) => r.status !== 201).status);
    expect(await variance(budgets[1])).toBe('-10000');
    expect(
      db
        .prepare(
          "SELECT transaction_id FROM postings GROUP BY transaction_id HAVING sum(CASE side WHEN 'debit' THEN amount_minor ELSE -amount_minor END)=0",
        )
        .all(),
    ).toHaveLength(5);
    const later = '2028-03-01T12:00:00Z';
    expect(
      (await post(`/transactions/${first.id}/reverse`, { ...reverse, occurredAt: later })).status,
    ).toBe(201);
    expect((await post(`${path}/refund`, refund)).status).toBe(422);
    expect((await post(`${path}/refund`, { ...refund, occurredAt: later })).status).toBe(201);
  } finally {
    db.close();
    store.close();
    rmSync(folder, { recursive: true, force: true });
  }
});
