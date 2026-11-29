import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createJournalTransaction } from '@finpath/core';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { expect, test } from 'vitest';
import { createApp } from '../src/index.ts';

test('car completion and optional future budget acceptance are separate, scoped and auditable', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'finpath-m06-03-'));
  const store = openLocalLedger({
    databasePath: join(dir, 'fixture.sqlite3'),
    seedDemoWorkspace: true,
  });
  const app = createApp(
    { runtime: 'local-node', appEnv: 'development', nodeEnv: 'development', mockAuth: 'true' },
    store,
  );
  const ws = 'synthetic-local-workspace';
  const actor = 'synthetic-local-developer';
  const at = '2025-01-01T12:00:00.000Z';
  const money = (amountMinor) => ({ currency: 'CAD', amountMinor });
  const post = (path, input) =>
    app.request(`http://127.0.0.1:8787/api/v1/private/goals/car/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  try {
    await store.goals.create(
      ws,
      actor,
      {
        id: 'car',
        title: 'Synthetic car',
        goalType: 'simple',
        deadline: null,
        target: money(200000n),
        components: [],
      },
      at,
    );
    await store.goals.transition(ws, actor, 'car', 1, 'queued', 'Fixture', at);
    await store.goals.transition(ws, actor, 'car', 2, 'active', 'Fixture', at);
    expect((await post('car-purchase', { expectedVersion: 3 })).status).toBe(422);

    const opening = createJournalTransaction(
      {
        id: 'opening',
        workspaceId: ws,
        actorId: actor,
        occurredAt: at,
        description: 'Synthetic opening',
        kind: 'opening_balance',
        postings: [
          { accountId: 'demo-checking-cad', side: 'debit', amount: money(300000n) },
          { accountId: 'demo-opening-equity-cad', side: 'credit', amount: money(300000n) },
        ],
      },
      await store.ledger.listAccounts(ws),
    );
    await store.ledger.createAtomically(opening, 'opening', 'opening');
    await store.reservations.commit(ws, actor, {
      groupId: 'reserve-car',
      accountId: 'demo-checking-cad',
      goalId: 'car',
      action: 'reserve',
      amount: money(200000n),
      at,
    });
    const journal = await store.ledger.listTransactions(ws, 20);
    const reservation = await store.reservations.history(ws, 'demo-checking-cad');
    expect((await post('car-purchase', { expectedVersion: 3 })).status).toBe(200);
    expect(
      (await store.goals.history(ws, 'car')).slice(-3).map(({ newState }) => newState),
    ).toEqual(['funded', 'executing', 'completed']);

    const category = (await store.categories.list(ws)).find(
      ({ flowType }) => flowType === 'expense',
    );
    const month = {
      periodType: 'monthly',
      periodStart: '2099-02-01',
      periodEnd: '2099-03-01',
      currency: 'CAD',
    };
    await store.budgets.createDraft(ws, actor, 'active', {
      ...month,
      lines: [{ categoryId: category.id, planned: money(10000n) }],
    });
    await store.budgets.activate(ws, 'active', 1, at);
    const request = {
      periodStart: month.periodStart,
      costs: [
        { kind: 'insurance', categoryId: category.id, amountMinor: '12000' },
        { kind: 'parking', categoryId: category.id, amountMinor: '8000' },
      ],
    };
    const before = await store.budgets.list(ws);
    expect(
      (await post('car-costs/preview', { ...request, periodStart: '2020-01-01' })).status,
    ).toBe(422);
    const response = await post('car-costs/preview', request);
    expect(response.status).toBe(200);
    const preview = await response.json();
    expect(preview.lines).toEqual([{ categoryId: category.id, plannedMinor: '30000' }]);
    expect(await store.budgets.list(ws)).toEqual(before);
    const input = { request, previewHash: preview.previewHash };
    const confirmation = await post('car-costs/confirm', input);
    expect(confirmation.status).toBe(200);
    const accepted = await confirmation.json();
    expect(await (await post('car-costs/confirm', input)).json()).toEqual(accepted);
    expect(await store.budgets.get(ws, accepted.budgetId)).toMatchObject({
      state: 'draft',
      version: 2,
      lines: [{ planned: money(30000n) }],
    });
    expect(await store.budgets.get(ws, 'active')).toEqual(before[0]);
    expect(await store.budgets.list(ws)).toHaveLength(2);
    const otherCategory = (await store.categories.list(ws)).find(
      ({ id, flowType }) => id !== category.id && flowType === 'expense',
    );
    const otherRequest = {
      periodStart: month.periodStart,
      costs: [{ kind: 'maintenance', categoryId: otherCategory.id, amountMinor: '9000' }],
    };
    const otherPreview = await (await post('car-costs/preview', otherRequest)).json();
    const concurrent = createApp(
      { runtime: 'local-node', appEnv: 'development', nodeEnv: 'development', mockAuth: 'true' },
      {
        ...store,
        budgets: {
          ...store.budgets,
          async createDraft(...args) {
            await store.categories.archive(ws, category.id, at);
            return store.budgets.createDraft(...args);
          },
        },
      },
    );
    const conflict = await concurrent.request(
      'http://127.0.0.1:8787/api/v1/private/goals/car/car-costs/confirm',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ request: otherRequest, previewHash: otherPreview.previewHash }),
      },
    );
    expect(conflict.status).toBe(409);
    expect((await post('car-costs/preview', otherRequest)).status).toBe(422);
    expect(await store.budgets.list(ws)).toHaveLength(2);
    expect(await store.budgets.get(ws, 'active')).toEqual(before[0]);
    expect(await store.ledger.listTransactions(ws, 20)).toEqual(journal);
    expect(await store.reservations.history(ws, 'demo-checking-cad')).toEqual(reservation);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
