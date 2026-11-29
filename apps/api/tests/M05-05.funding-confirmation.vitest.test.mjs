import { FundingPlanHistorySchema } from '@finpath/contracts';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { expect, test } from 'vitest';
import { createApp } from '../src/index.ts';

const workspace = 'synthetic-local-workspace';
const actor = 'synthetic-local-developer';
const route = 'http://127.0.0.1:8787/api/v1/private/funding-plans';
const at = '2025-12-01T12:00:00.000Z';
const auth = {
  runtime: 'local-node',
  appEnv: 'development',
  nodeEnv: 'development',
  mockAuth: 'true',
};

test('confirmation verifies fresh input, saves once, reflects an immutable version and leaves the ledger untouched', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'finpath-m05-05-'));
  const databasePath = join(directory, 'fixture.sqlite3');
  const store = openLocalLedger({ databasePath, seedDemoWorkspace: true });
  const separate = openLocalLedger({ databasePath, seedDemoWorkspace: false });
  const app = createApp(auth, store);
  const secondApp = createApp(auth, separate);
  const db = new DatabaseSync(databasePath);
  const body = {
    goalIds: ['car'],
    forecastHorizon: 1,
    includeConfirmation: true,
    overrides: {
      goalPolicies: { car: { importance: 5, delayCost: 5 } },
      cashFlow: {
        asOf: '2026-01-01',
        currency: 'CAD',
        essentialMonthlyOutflow: '100000',
        reserveMonths: 0,
        warningBuffer: '0',
        floorViolationCritical: true,
        committedOutlays: [],
        months: [
          { month: '2026-01', netReceipts: '200000', essentials: '100000', mandatoryDebt: '0' },
        ],
      },
    },
  };
  const post = (url, input, handler = app) =>
    handler.request(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  const preview = async (input = body) => (await post(`${route}/preview`, input)).json();
  const confirm = (plan, input = body, handler = app) =>
    post(
      `${route}/${plan.confirmation.planId}/confirm`,
      {
        expectedVersion: plan.confirmation.expectedVersion,
        inputsHash: plan.inputsHash,
        previewRequest: input,
      },
      handler,
    );
  const unchanged = () =>
    ['goals', 'goal_events', 'allocation_events', 'journal_transactions', 'postings'].map((table) =>
      db.prepare(`SELECT * FROM ${table}`).all(),
    );

  try {
    await store.goals.create(
      workspace,
      actor,
      {
        id: 'car',
        title: 'Synthetic car',
        goalType: 'simple',
        target: { currency: 'CAD', amountMinor: 1200000n },
        deadline: '2026-12-31',
        components: [],
      },
      at,
    );
    await store.goals.transition(workspace, actor, 'car', 1, 'queued', 'Fixture', at);
    const original = await preview();
    expect(original.confirmation.expectedVersion).toBe(0);
    expect(await (await app.request(route)).json()).toEqual([]);
    await store.goals.transition(workspace, actor, 'car', 2, 'active', 'Fixture', at);
    expect((await confirm(original)).status).toBe(409);

    const atWrite = await preview();
    const racing = createApp(auth, {
      ...store,
      fundingPlans: {
        ...store.fundingPlans,
        async accept(record) {
          await separate.goals.transition(workspace, actor, 'car', 3, 'paused', 'Fixture race', at);
          return store.fundingPlans.accept(record);
        },
      },
    });
    expect((await confirm(atWrite, body, racing)).status).toBe(409);
    expect(await store.fundingPlans.list(workspace)).toEqual([]);
    await store.goals.transition(workspace, actor, 'car', 4, 'active', 'Fixture', at);
    const baseline = await preview();
    const alternateRequest = structuredClone(body);
    alternateRequest.overrides.cashFlow.months[0].netReceipts = '150000';
    const alternate = await preview(alternateRequest);
    const prior = unchanged();
    expect((await confirm(baseline, alternateRequest)).status).toBe(409);
    expect((await confirm(baseline, body, createApp(undefined, store))).status).toBe(401);

    const role = db.prepare(
      'UPDATE memberships SET role = ? WHERE workspace_id = ? AND user_id = ?',
    );
    role.run('viewer', workspace, actor);
    expect((await confirm(baseline)).status).toBe(422);
    expect(await store.fundingPlans.list(workspace)).toEqual([]);
    role.run('owner', workspace, actor);
    const [left, right] = await Promise.all([
      confirm(baseline),
      confirm(baseline, body, secondApp),
    ]);
    expect([left.status, right.status]).toEqual([200, 200]);
    const accepted = await left.json();
    const future = { ...accepted, proposal: { ...accepted.proposal, version: '1.1.0' } };
    expect(FundingPlanHistorySchema.parse([accepted, future])).toEqual([accepted, future]);
    expect(await right.json()).toEqual(accepted);
    expect(accepted).toMatchObject({
      revision: 1,
      acceptedBy: actor,
      proposal: {
        algorithmId: 'GOAL_ALLOC_RULES',
        version: '1.0.0',
        inputsHash: baseline.inputsHash,
      },
    });
    expect((await confirm(alternate, alternateRequest)).status).toBe(409);
    expect(await (await app.request(route)).json()).toEqual([accepted]);
    expect((await store.decisions.read(workspace, accepted.id)).inputHash).toBe(
      baseline.inputsHash,
    );
    expect(await store.fundingPlans.read('synthetic-other-workspace', accepted.id)).toBeUndefined();
    expect(() => db.exec("UPDATE funding_plan_acceptances SET proposal_json = '{}'")).toThrow(
      'immutable',
    );
    expect(unchanged()).toEqual(prior);
  } finally {
    db.close();
    separate.close();
    store.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
