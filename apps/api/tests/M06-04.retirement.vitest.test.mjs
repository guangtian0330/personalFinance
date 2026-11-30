import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createJournalTransaction, retirementStageAt } from '@finpath/core';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { expect, test } from 'vitest';
import { createApp } from '../src/index.ts';

test('retirement stage advances on the selected local days', () => {
  const transition = '2029-03-01';
  const drawdown = '2029-04-01';
  expect(retirementStageAt('2029-02-28', transition, drawdown)).toBe('accumulation');
  expect(retirementStageAt(transition, transition, drawdown)).toBe('transition');
  expect(retirementStageAt('2029-03-31', transition, drawdown)).toBe('transition');
  expect(retirementStageAt(drawdown, transition, drawdown)).toBe('drawdown');
});

test('retirement consent preserves historic budgets, other goals and posted income', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'finpath-m06-04-'));
  const databasePath = join(folder, 'fixture.sqlite3');
  const store = openLocalLedger({
    databasePath,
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
  const route = 'http://127.0.0.1:8787/api/v1/private/retirement-transitions';
  const post = (path, input) =>
    app.request(`${route}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  try {
    const [food, other] = (await store.categories.list(ws)).filter(
      ({ flowType }) => flowType === 'expense',
    );
    for (const [id, periodStart, periodEnd] of [
      ['past', '2025-01-01', '2025-02-01'],
      ['future-basis', '2099-02-01', '2099-03-01'],
    ]) {
      await store.budgets.createDraft(ws, actor, id, {
        periodType: 'monthly',
        periodStart,
        periodEnd,
        currency: 'CAD',
        lines: [
          { categoryId: food.id, planned: money(25000n) },
          { categoryId: other.id, planned: money(10000n) },
        ],
      });
      await store.budgets.activate(ws, id, 1, at);
    }
    await store.goals.create(
      ws,
      actor,
      {
        id: 'trip',
        title: 'Synthetic trip',
        goalType: 'simple',
        deadline: null,
        target: money(100000n),
        components: [],
      },
      at,
    );
    const income = createJournalTransaction(
      {
        id: 'income',
        workspaceId: ws,
        actorId: actor,
        kind: 'income',
        occurredAt: at,
        description: 'Synthetic ongoing income',
        postings: [
          { accountId: 'demo-checking-cad', side: 'debit', amount: money(100000n) },
          { accountId: 'demo-salary-cad', side: 'credit', amount: money(100000n) },
        ],
      },
      await store.ledger.listAccounts(ws),
    );
    await store.ledger.createAtomically(income, 'synthetic-income', 'synthetic-income');
    const past = await store.budgets.get(ws, 'past');
    const before = await store.budgets.list(ws);
    const goals = await store.goals.list(ws);
    const journal = await store.ledger.listTransactions(ws, 20);
    const request = {
      effectiveDate: '2099-02-01',
      drawdownDate: '2099-05-01',
      expenses: [{ kind: 'food', categoryId: food.id, amountMinor: '32000' }],
      incomes: [
        { kind: 'pension', amountMinor: '120000' },
        { kind: 'employment', amountMinor: '80000' },
      ],
    };
    expect(
      (await post('preview', { ...request, drawdownDate: request.effectiveDate })).status,
    ).toBe(422);
    const result = await post('preview', request);
    expect(result.status).toBe(200);
    const proposal = await result.json();
    expect(proposal).toMatchObject({
      stage: 'accumulation',
      effectiveAt: '2099-02-01T05:00:00.000Z',
      projectedIncomeMinor: '200000',
    });
    expect(
      new Map(proposal.lines.map(({ categoryId, plannedMinor }) => [categoryId, plannedMinor])),
    ).toEqual(
      new Map([
        [food.id, '32000'],
        [other.id, '10000'],
      ]),
    );
    expect(await store.budgets.list(ws)).toEqual(before);
    expect(await store.budgets.listRetirementTransitions(ws)).toEqual([]);
    const confirm = { request, previewHash: proposal.previewHash };
    const confirmation = await post('confirm', confirm);
    expect(confirmation.status).toBe(200);
    const record = await confirmation.json();
    expect(await (await post('confirm', confirm)).json()).toEqual(record);
    expect(await store.budgets.get(ws, record.budgetId)).toMatchObject({
      state: 'active',
      version: 2,
      effectiveAt: proposal.effectiveAt,
      periodStart: request.effectiveDate,
    });
    expect(await store.budgets.get(ws, 'future-basis')).toMatchObject({
      state: 'superseded',
      lines: before.find(({ id }) => id === 'future-basis').lines,
    });
    expect(await (await app.request(route)).json()).toEqual([
      { budgetId: record.budgetId, snapshot: proposal },
    ]);
    const native = new DatabaseSync(databasePath);
    try {
      expect(() =>
        native
          .prepare("INSERT OR REPLACE INTO retirement_transitions VALUES (?, ?, '{}')")
          .run(ws, record.budgetId),
      ).toThrow('immutable');
    } finally {
      native.close();
    }
    expect(await store.budgets.get(ws, 'past')).toEqual(past);
    expect(await store.goals.list(ws)).toEqual(goals);
    expect(await store.ledger.listTransactions(ws, 20)).toEqual(journal);
  } finally {
    store.close();
    rmSync(folder, { recursive: true, force: true });
  }
});
