import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createJournalTransaction } from '@finpath/core';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { expect, test } from 'vitest';
import { hashInputs } from '../src/audit-hash.ts';
import { createApp } from '../src/index.ts';

test('IT-004/007 isolates scenarios and serializes competing life-event versions', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'finpath-life-event-gate-'));
  const databasePath = join(folder, 'fixture.sqlite3');
  const store = openLocalLedger({ databasePath, seedDemoWorkspace: true });
  const concurrent = openLocalLedger({ databasePath, seedDemoWorkspace: false });
  const auth = {
    runtime: 'local-node',
    appEnv: 'development',
    nodeEnv: 'development',
    mockAuth: 'true',
  };
  const app = createApp(auth, store);
  const second = createApp(auth, concurrent);
  const root = 'http://127.0.0.1:8787/api/v1/private';
  const ws = 'synthetic-local-workspace';
  const actor = 'synthetic-local-developer';
  const at = '2025-01-02T12:00:00.000Z';
  const money = (amountMinor) => ({ currency: 'CAD', amountMinor });
  const post = (path, input, server = app) =>
    server.request(`${root}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  const read = async (path) => {
    const response = await app.request(`${root}/${path}`);
    expect(response.status).toBe(200);
    return response.json();
  };
  const preview = async (path, input) => {
    const response = await post(path, input);
    expect(response.status).toBe(200);
    return response.json();
  };
  const journalEvidence = async () =>
    hashInputs({
      accounts: await store.ledger.listAccounts(ws),
      transactions: await store.ledger.listTransactions(ws, 25),
      reservations: await store.reservations.history(ws, 'demo-checking-cad'),
      plans: await store.fundingPlans.list(ws),
    });

  try {
    const expense = (await store.categories.list(ws)).find(
      ({ flowType }) => flowType === 'expense',
    );
    const accounts = await store.ledger.listAccounts(ws);
    for (const [id, kind, postings] of [
      [
        'income',
        'income',
        [
          { accountId: 'demo-checking-cad', side: 'debit', amount: money(500000n) },
          { accountId: 'demo-salary-cad', side: 'credit', amount: money(500000n) },
        ],
      ],
      [
        'expense',
        'expense',
        [
          {
            accountId: 'demo-food-cad',
            side: 'debit',
            amount: money(10000n),
            categoryId: expense.id,
          },
          { accountId: 'demo-checking-cad', side: 'credit', amount: money(10000n) },
        ],
      ],
    ]) {
      const entry = createJournalTransaction(
        {
          id,
          kind,
          postings,
          workspaceId: ws,
          actorId: actor,
          occurredAt: at,
          description: 'Synthetic fixture',
        },
        accounts,
      );
      await store.ledger.createAtomically(entry, id, id);
    }
    for (const [id, deadline] of [
      ['car', null],
      ['trip', '2099-05-01'],
    ]) {
      await store.goals.create(
        ws,
        actor,
        {
          id,
          title: id,
          goalType: 'simple',
          deadline,
          components: [],
          target: money(200000n),
        },
        at,
      );
      await store.goals.transition(ws, actor, id, 1, 'queued', 'Synthetic fixture', at);
      await store.goals.transition(ws, actor, id, 2, 'active', 'Synthetic fixture', at);
    }
    await store.reservations.commit(ws, actor, {
      groupId: 'reserve-car',
      accountId: 'demo-checking-cad',
      goalId: 'car',
      action: 'reserve',
      amount: money(200000n),
      at,
    });
    expect((await post('goals/car/car-purchase', { expectedVersion: 3 })).status).toBe(200);
    for (const [id, periodStart, periodEnd] of [
      ['past', '2025-01-01', '2025-02-01'],
      ['basis', '2099-02-01', '2099-03-01'],
    ]) {
      await store.budgets.createDraft(ws, actor, id, {
        periodType: 'monthly',
        periodStart,
        periodEnd,
        currency: 'CAD',
        lines: [{ categoryId: expense.id, planned: money(20000n) }],
      });
      await store.budgets.activate(ws, id, 1, at);
    }
    const planInput = {
      goalIds: ['trip'],
      forecastHorizon: 1,
      includeConfirmation: true,
      overrides: {
        goalPolicies: { trip: { importance: 3, delayCost: 3 } },
        cashFlow: {
          asOf: '2099-02-01',
          currency: 'CAD',
          reserveMonths: 0,
          essentialMonthlyOutflow: '250000',
          warningBuffer: '0',
          floorViolationCritical: false,
          committedOutlays: [],
          months: [
            {
              month: '2099-02',
              netReceipts: '500000',
              essentials: '250000',
              mandatoryDebt: '50000',
            },
          ],
        },
      },
    };
    const plan = await preview('funding-plans/preview', planInput);
    const savedPlan = await post(`funding-plans/${plan.confirmation.planId}/confirm`, {
      expectedVersion: 0,
      inputsHash: plan.inputsHash,
      previewRequest: planInput,
    });
    expect(savedPlan.status).toBe(200);
    const officialPlans = await read('funding-plans');
    expect(officialPlans).toHaveLength(1);
    const goalBefore = await store.goals.list(ws);
    const budgetBefore = await read('budgets');
    const historicalReport = await read('budgets/past/variance');
    const before = await journalEvidence();
    const scenarioRequest = {
      baseline: {
        asOf: '2099-02-01T15:00:00.000Z',
        currency: 'CAD',
        horizonMonths: 1,
        reserveMonths: 0,
        warningBufferMinor: '0',
        essentialMonthlyOutflowMinor: '250000',
        floorViolationCritical: false,
        rules: [
          {
            id: 'pay',
            kind: 'netReceipt',
            frequency: 'monthly',
            startDate: '2099-02-02',
            amountMinor: '500000',
            confidence: 'verified',
          },
          {
            id: 'essentials',
            kind: 'essential',
            frequency: 'monthly',
            startDate: '2099-02-02',
            amountMinor: '250000',
            confidence: 'verified',
          },
          {
            id: 'debt',
            kind: 'mandatoryDebt',
            frequency: 'monthly',
            startDate: '2099-02-02',
            amountMinor: '50000',
            confidence: 'verified',
          },
        ],
      },
      changes: {
        incomeShock: { ruleId: 'pay', decreaseMinor: '100000' },
        deadlineDelay: { goalId: 'trip', deadline: '2099-06-01' },
      },
    };
    const scenario = await post('scenarios', scenarioRequest);
    expect(scenario.status).toBe(201);
    const detached = await scenario.json();
    expect(detached.baseline[0].safeCapacityMinor).toBe('200000');
    expect(detached.scenario[0].safeCapacityMinor).toBe('100000');
    expect(await (await post('scenarios', scenarioRequest)).json()).toEqual(detached);
    expect(await read('budgets')).toEqual(budgetBefore);

    const carRequest = {
      periodStart: '2099-02-01',
      costs: [{ kind: 'insurance', categoryId: expense.id, amountMinor: '12000' }],
    };
    const car = await preview('goals/car/car-costs/preview', carRequest);
    const retirementRequest = {
      effectiveDate: '2099-02-01',
      drawdownDate: '2099-05-01',
      expenses: [{ kind: 'food', categoryId: expense.id, amountMinor: '33000' }],
      incomes: [{ kind: 'pension', amountMinor: '125000' }],
    };
    const alternativeRequest = {
      ...retirementRequest,
      expenses: [{ ...retirementRequest.expenses[0], amountMinor: '39000' }],
    };
    const [retirement, alternative] = await Promise.all([
      preview('retirement-transitions/preview', retirementRequest),
      preview('retirement-transitions/preview', alternativeRequest),
    ]);
    expect(await read('budgets')).toEqual(budgetBefore);
    expect(await journalEvidence()).toBe(before);

    const confirmCar = { request: carRequest, previewHash: car.previewHash };
    const carResponse = await post('goals/car/car-costs/confirm', confirmCar);
    expect(carResponse.status).toBe(200);
    const savedCar = await carResponse.json();
    expect(await (await post('goals/car/car-costs/confirm', confirmCar)).json()).toEqual(savedCar);
    expect(await store.budgets.get(ws, savedCar.budgetId)).toMatchObject({
      state: 'draft',
      version: 2,
    });

    const candidates = [
      { request: retirementRequest, previewHash: retirement.previewHash },
      { request: alternativeRequest, previewHash: alternative.previewHash },
    ];
    const results = await Promise.all(
      candidates.map((body, index) =>
        post('retirement-transitions/confirm', body, index === 0 ? app : second),
      ),
    );
    expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
    const winner = results.findIndex(({ status }) => status === 200);
    const saved = await results[winner].json();
    expect(await (await post('retirement-transitions/confirm', candidates[winner])).json()).toEqual(
      saved,
    );
    const after = await read('budgets');
    expect(after).toHaveLength(budgetBefore.length + 2);
    expect(await store.budgets.get(ws, saved.budgetId)).toMatchObject({
      state: 'active',
      version: 3,
      effectiveAt: '2099-02-01T05:00:00.000Z',
    });
    expect(await read('retirement-transitions')).toHaveLength(1);
    expect(await read('budgets/past/variance')).toEqual(historicalReport);
    expect(await read('funding-plans')).toEqual(officialPlans);
    expect(await store.goals.list(ws)).toEqual(goalBefore);
    expect(await journalEvidence()).toBe(before);
  } finally {
    concurrent.close();
    store.close();
    rmSync(folder, { recursive: true, force: true });
  }
});
