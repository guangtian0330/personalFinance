import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createJournalTransaction, proposeFundingPlan } from '@finpath/core';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { expect, test } from 'vitest';
import { createApp } from '../src/index.ts';

const ws = 'synthetic-local-workspace';
const actor = 'synthetic-local-developer';
const at = '2025-12-01T12:00:00.000Z';
const bank = 'demo-checking-cad';
const money = (amountMinor) => ({ currency: 'CAD', amountMinor });
const endpoint = 'http://127.0.0.1:8787/api/v1/private/funding-plans/preview';

test('IT-004 preview uses saved goals and reservations and leaves durable state unchanged', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'finpath-m05-04-'));
  const databasePath = join(directory, 'fixture.sqlite3');
  const store = openLocalLedger({ databasePath, seedDemoWorkspace: true });
  const app = createApp(
    { runtime: 'local-node', appEnv: 'development', nodeEnv: 'development', mockAuth: 'true' },
    store,
  );
  const db = new DatabaseSync(databasePath);
  const policy = { car: { importance: 5, delayCost: 5 }, trip: { importance: 1, delayCost: 1 } };
  const request = {
    goalIds: ['car', 'trip', 'retirement'],
    forecastHorizon: 1,
    overrides: {
      goalPolicies: policy,
      remainderGoalId: 'retirement',
      cashFlow: {
        asOf: '2026-01-01',
        currency: 'CAD',
        essentialMonthlyOutflow: '200000',
        reserveMonths: 0,
        warningBuffer: '0',
        floorViolationCritical: true,
        committedOutlays: [],
        months: [
          { month: '2026-01', netReceipts: '500000', essentials: '250000', mandatoryDebt: '50000' },
        ],
      },
    },
  };
  const post = (body, handler = app) =>
    handler.request(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  const amounts = (result) =>
    Object.fromEntries(result.lines.map(({ goalId, proposedMinor }) => [goalId, proposedMinor]));

  try {
    for (const [id, targetMinor, deadline] of [
      ['car', 1200000n, '2026-12-31'],
      ['trip', 370000n, '2027-06-30'],
      ['retirement', 5000000n, null],
    ]) {
      await store.goals.create(
        ws,
        actor,
        {
          id,
          title: id,
          goalType: 'simple',
          target: money(targetMinor),
          deadline,
          components: [],
        },
        at,
      );
      await store.goals.transition(ws, actor, id, 1, 'queued', 'Fixture', at);
      await store.goals.transition(ws, actor, id, 2, 'active', 'Fixture', at);
    }
    const opening = createJournalTransaction(
      {
        id: 'opening',
        workspaceId: ws,
        actorId: actor,
        kind: 'opening_balance',
        occurredAt: at,
        description: 'Synthetic opening',
        postings: [
          { accountId: bank, side: 'debit', amount: money(490000n) },
          { accountId: 'demo-savings-cad', side: 'debit', amount: money(10000n) },
          { accountId: 'demo-opening-equity-cad', side: 'credit', amount: money(500000n) },
        ],
      },
      await store.ledger.listAccounts(ws),
    );
    await store.ledger.createAtomically(opening, 'opening', 'opening');
    await store.reservations.commit(ws, actor, {
      groupId: 'trip-reserve',
      accountId: 'demo-savings-cad',
      goalId: 'trip',
      action: 'reserve',
      amount: money(10000n),
      at,
    });
    db.prepare('UPDATE accounts SET archived_at = ? WHERE id = ? AND workspace_id = ?').run(
      at,
      'demo-savings-cad',
      ws,
    );
    const planningSnapshot = await store.reservations.fundingPlanSnapshot(ws, 'CAD');
    expect(planningSnapshot.availableByAccount.has('demo-savings-cad')).toBe(false);
    expect(planningSnapshot.reservedByGoal.get('trip')).toBe(10000n);
    expect(
      (await store.reservations.fundingPlanSnapshot('synthetic-other-workspace', 'CAD')).goals,
    ).toEqual([]);
    const snapshot = () =>
      [
        'accounts',
        'goals',
        'goal_events',
        'allocation_events',
        'journal_transactions',
        'postings',
        'funding_plan_versions',
      ].map((table) => db.prepare(`SELECT * FROM ${table}`).all());
    const before = snapshot();

    const baselineResponse = await post(request);
    expect(baselineResponse.status).toBe(200);
    const baseline = await baselineResponse.json();
    expect(baseline).toMatchObject({
      status: 'ready',
      algorithmId: 'GOAL_ALLOC_RULES',
      version: '1.0.0',
    });
    expect(amounts(baseline)).toEqual({ car: '100000', trip: '20000', retirement: '80000' });
    const reordered = await post({ ...request, goalIds: [...request.goalIds].reverse() });
    expect(await reordered.json()).toEqual(baseline);

    const shock = structuredClone(request);
    shock.overrides.cashFlow.months[0].netReceipts = '400000';
    const shockResponse = await post(shock);
    const projected = await shockResponse.json();
    expect(amounts(projected)).toEqual({ car: '100000', trip: '0', retirement: '0' });
    expect(projected.inputsHash).not.toBe(baseline.inputsHash);
    expect(projected.warnings).toContain('FUNDING_SHORTFALL');

    const missing = await post({ ...request, overrides: undefined });
    expect(await missing.json()).toMatchObject({ status: 'insufficientData', lines: [] });
    const unknown = structuredClone(request);
    unknown.overrides.cashFlow.months[0].essentials = null;
    expect(await (await post(unknown)).json()).toMatchObject({
      status: 'insufficientData',
      lines: [],
    });
    const protectedPlan = structuredClone(shock);
    protectedPlan.overrides.goalPolicies.car.protectedMinor = '100001';
    expect(await (await post(protectedPlan)).json()).toMatchObject({
      status: 'infeasible',
      lines: [],
      warnings: ['PROTECTED_CONTRIBUTION_CONFLICT'],
    });
    expect(
      (await post({ ...request, goalIds: ['synthetic-other-tenant-goal'], overrides: undefined }))
        .status,
    ).toBe(404);
    expect((await post(request, createApp(undefined, store))).status).toBe(401);
    expect(snapshot()).toEqual(before);
  } finally {
    db.close();
    store.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('allocation caps active slots, respects zero capacity and clips final minor-unit rounding', () => {
  const candidates = ['a', 'b', 'c', 'd'].map((id) => ({
    id,
    gapMinor: 1n,
    remainingMonths: 3,
    active: false,
    protectedMinor: 0n,
  }));
  const plan = proposeFundingPlan(
    [
      { month: '2026-01', capacityMinor: 3n },
      { month: '2026-02', capacityMinor: 0n },
    ],
    candidates,
    0,
  );
  expect(plan.lines.map(({ proposedMinor }) => proposedMinor)).toEqual([
    '1',
    '1',
    '1',
    '0',
    '0',
    '0',
    '0',
    '0',
  ]);
  expect(plan.lines.find(({ goalId }) => goalId === 'd').reasonCodes).toContain('GOAL_LIMIT');
  const blocked = proposeFundingPlan(
    [{ month: '2026-01', capacityMinor: 3n }],
    [{ ...candidates[0], protectedMinor: 1n }],
    3,
  );
  expect(blocked).toMatchObject({
    status: 'infeasible',
    warnings: ['PROTECTED_GOAL_LIMIT'],
    lines: [],
  });
});

test('due-today need reports the full shortfall without assigning a contribution', () => {
  const proposal = proposeFundingPlan(
    [{ month: '2026-01', capacityMinor: 10n }],
    [{ id: 'due', gapMinor: 9n, remainingMonths: 0, active: true, protectedMinor: 0n }],
    1,
  );
  expect(proposal.lines[0]).toMatchObject({
    proposedMinor: '0',
    shortfallMinor: '9',
    reasonCodes: expect.arrayContaining(['DEADLINE_SHORTFALL']),
  });
});
