import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createJournalTransaction } from '@finpath/core';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { expect, test } from 'vitest';
import { createApp } from '../src/index.ts';

const workspace = 'synthetic-local-workspace';
const actor = 'synthetic-local-developer';
const at = '2027-12-01T12:00:00.000Z';
const base = 'http://127.0.0.1:8787/api/v1/private';
const auth = {
  runtime: 'local-node',
  appEnv: 'development',
  nodeEnv: 'development',
  mockAuth: 'true',
};
const money = (amountMinor) => ({ currency: 'CAD', amountMinor });

test('detached IT-004 and deadline overlays replay without altering workspace financial history', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'finpath-m06-02-'));
  const databasePath = join(folder, 'ledger.sqlite3');
  let store = openLocalLedger({ databasePath, seedDemoWorkspace: true });
  let app = createApp(auth, store);
  const db = new DatabaseSync(databasePath);
  const post = (path, input, handler = app) =>
    handler.request(`${base}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  const list = async () => (await app.request(`${base}/scenarios`)).json();
  const scenario = {
    baseline: {
      asOf: '2028-01-01T12:00:00.000Z',
      currency: 'CAD',
      horizonMonths: 2,
      reserveMonths: 0,
      warningBufferMinor: '0',
      essentialMonthlyOutflowMinor: '250000',
      floorViolationCritical: true,
      rules: [
        {
          id: 'pay',
          kind: 'netReceipt',
          frequency: 'monthly',
          startDate: '2028-01-02',
          amountMinor: '500000',
          confidence: 'verified',
        },
        {
          id: 'essential',
          kind: 'essential',
          frequency: 'monthly',
          startDate: '2028-01-02',
          amountMinor: '250000',
          confidence: 'verified',
        },
        {
          id: 'debt',
          kind: 'mandatoryDebt',
          frequency: 'monthly',
          startDate: '2028-01-02',
          amountMinor: '50000',
          confidence: 'verified',
        },
      ],
    },
    changes: {
      incomeShock: { ruleId: 'pay', decreaseMinor: '100000' },
      deadlineDelay: { goalId: 'car', deadline: '2029-01-31' },
    },
  };
  try {
    await store.goals.create(
      workspace,
      actor,
      {
        id: 'car',
        title: 'Synthetic car',
        goalType: 'simple',
        deadline: '2028-12-31',
        target: money(1200000n),
        components: [],
      },
      at,
    );
    await store.goals.transition(workspace, actor, 'car', 1, 'queued', 'Synthetic fixture', at);
    const opening = createJournalTransaction(
      {
        id: 'opening',
        workspaceId: workspace,
        actorId: actor,
        kind: 'opening_balance',
        occurredAt: at,
        description: 'Synthetic opening',
        postings: [
          { accountId: 'demo-checking-cad', side: 'debit', amount: money(500000n) },
          { accountId: 'demo-opening-equity-cad', side: 'credit', amount: money(500000n) },
        ],
      },
      await store.ledger.listAccounts(workspace),
    );
    await store.ledger.createAtomically(opening, 'opening', 'opening');
    const afterCutoff = createJournalTransaction(
      {
        id: 'after-cutoff',
        workspaceId: workspace,
        actorId: actor,
        kind: 'income',
        occurredAt: '2028-01-01T18:00:00.000Z',
        description: 'Synthetic later payroll',
        postings: [
          { accountId: 'demo-checking-cad', side: 'debit', amount: money(500000n) },
          { accountId: 'demo-salary-cad', side: 'credit', amount: money(500000n) },
        ],
      },
      await store.ledger.listAccounts(workspace),
    );
    await store.ledger.createAtomically(afterCutoff, 'after-cutoff', 'after-cutoff');
    const categories = await store.categories.list(workspace);
    await store.budgets.createDraft(workspace, actor, 'synthetic-budget', {
      periodType: 'monthly',
      periodStart: '2028-01-01',
      periodEnd: '2028-02-01',
      currency: 'CAD',
      lines: [
        {
          categoryId: categories.find(({ flowType }) => flowType === 'expense').id,
          planned: money(10000n),
        },
      ],
    });
    const planInput = {
      goalIds: ['car'],
      forecastHorizon: 1,
      includeConfirmation: true,
      overrides: {
        goalPolicies: { car: { importance: 5, delayCost: 5 } },
        cashFlow: {
          asOf: '2028-01-01',
          currency: 'CAD',
          reserveMonths: 0,
          essentialMonthlyOutflow: '250000',
          warningBuffer: '0',
          floorViolationCritical: true,
          committedOutlays: [],
          months: [
            {
              month: '2028-01',
              netReceipts: '500000',
              essentials: '250000',
              mandatoryDebt: '50000',
            },
          ],
        },
      },
    };
    const preview = await (await post('funding-plans/preview', planInput)).json();
    expect(
      (
        await post(`funding-plans/${preview.confirmation.planId}/confirm`, {
          expectedVersion: 0,
          inputsHash: preview.inputsHash,
          previewRequest: planInput,
        })
      ).status,
    ).toBe(200);
    const workingTables = [
      'journal_transactions',
      'postings',
      'budget_versions',
      'budget_lines',
      'goals',
      'goal_events',
      'allocation_events',
      'funding_plan_versions',
      'funding_plan_acceptances',
    ];
    const financialState = () =>
      workingTables.map((table) => db.prepare(`SELECT * FROM ${table}`).all());
    const before = financialState();
    db.exec(`
      INSERT INTO users (id) VALUES ('synthetic-other-actor');
      INSERT INTO workspaces (id, name, reporting_currency, timezone, created_by)
        VALUES ('synthetic-other-workspace', 'Synthetic', 'CAD', 'America/Toronto', 'synthetic-other-actor');
      INSERT INTO memberships (workspace_id, user_id, role)
        VALUES ('synthetic-other-workspace', 'synthetic-other-actor', 'owner');
    `);
    await store.goals.create(
      'synthetic-other-workspace',
      'synthetic-other-actor',
      {
        id: 'foreign-goal',
        title: 'Synthetic elsewhere',
        goalType: 'simple',
        deadline: '2028-12-31',
        target: money(100000n),
        components: [],
      },
      at,
    );
    const scopedBefore = financialState();
    expect(scopedBefore[0]).toEqual(before[0]);

    expect(await list()).toEqual([]);
    const response = await post('scenarios', scenario);
    expect(response.status).toBe(201);
    const result = await response.json();
    expect(result).toMatchObject({
      provenance: 'detachedScenario',
      version: '1.0.0',
      deadlineImpact: { goalId: 'car', baseline: '2028-12-31', scenario: '2029-01-31' },
    });
    expect(result.baseline.map(({ safeCapacityMinor }) => safeCapacityMinor)).toEqual([
      '200000',
      '200000',
    ]);
    expect(result.scenario.map(({ safeCapacityMinor }) => safeCapacityMinor)).toEqual([
      '100000',
      '100000',
    ]);
    expect(result.baselineHash).not.toBe(result.scenarioHash);
    expect(result.baseline[0].closingLiquidMinor).toBe('700000');
    const sameDay = structuredClone(scenario);
    sameDay.baseline.rules[0].startDate = '2028-01-01';
    sameDay.baseline.asOf = '2028-01-01T20:00:00.000Z';
    const cutoffCase = await (await post('scenarios', sameDay)).json();
    expect(cutoffCase.baseline[0]).toMatchObject({
      netReceiptsMinor: '0',
      closingLiquidMinor: '700000',
    });
    const replay = await post('scenarios', {
      ...scenario,
      baseline: { ...scenario.baseline, rules: [...scenario.baseline.rules].reverse() },
    });
    expect(await replay.json()).toEqual(result);
    const alternate = await post('scenarios', {
      ...scenario,
      changes: { incomeShock: { ruleId: 'pay', decreaseMinor: '50000' } },
    });
    expect((await alternate.json()).baselineHash).toBe(result.baselineHash);
    expect(await store.scenarios.list('synthetic-other-workspace')).toEqual([]);
    expect(
      (
        await post('scenarios', {
          ...scenario,
          changes: { incomeShock: { ruleId: 'pay', decreaseMinor: '600000' } },
        })
      ).status,
    ).toBe(422);
    expect(
      (
        await post('scenarios', {
          ...scenario,
          changes: { deadlineDelay: { goalId: 'foreign-goal', deadline: '2029-01-31' } },
        })
      ).status,
    ).toBe(404);
    expect((await post('scenarios', scenario, createApp(undefined, store))).status).toBe(401);
    expect(financialState()).toEqual(scopedBefore);
    expect(await list()).toHaveLength(3);
    store.close();
    store = openLocalLedger({ databasePath, seedDemoWorkspace: false });
    app = createApp(auth, store);
    expect(await list()).toContainEqual(result);
    expect(financialState()).toEqual(scopedBefore);
  } finally {
    db.close();
    store.close();
    rmSync(folder, { recursive: true, force: true });
  }
});
