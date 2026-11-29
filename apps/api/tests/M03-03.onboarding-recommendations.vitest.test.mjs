import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { expect, it } from 'vitest';
import { createApp } from '../src/index.ts';

const base = 'http://127.0.0.1:8787/api/v1/private';
const auth = {
  runtime: 'local-node',
  appEnv: 'development',
  nodeEnv: 'development',
  mockAuth: 'true',
};

it('M03-03 respects decline across repeat submissions and reopen', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'finpath-m03-03-'));
  const databasePath = join(directory, 'fixture.sqlite3');
  let store = openLocalLedger({ databasePath, seedDemoWorkspace: true });
  let app = createApp(auth, store);

  function request(payload) {
    return app.request(`${base}/onboarding`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  }
  async function submit(payload) {
    const response = await request(payload);
    expect(response.status).toBe(200);
    return response.json();
  }

  try {
    const incomplete = await submit({ needs: ['plan-budget'], step: 2, completed: false });
    expect(incomplete.recommendations).toEqual([]);
    const empty = await submit({
      householdScope: 'shared',
      nearGoal: 'planned-purchase',
      needs: [],
    });
    expect(empty.recommendations).toEqual([]);
    expect((await request({ needs: [], children: true })).status).toBe(400);
    expect((await request({ needs: [], declinedFeatureIds: ['unknown'] })).status).toBe(400);

    const selected = await submit({
      needs: ['plan-budget', 'save-for-goal'],
      includeRuleIds: true,
    });
    expect(selected.recommendations).toEqual([
      expect.objectContaining({
        featureId: 'budgets',
        ruleId: 'need.plan-budget',
        reason: expect.any(String),
      }),
      expect.objectContaining({
        featureId: 'goals',
        ruleId: 'need.save-for-goal',
        reason: expect.any(String),
      }),
    ]);
    const declined = await submit({
      needs: ['plan-budget', 'save-for-goal'],
      declinedFeatureIds: ['budgets'],
      includeRuleIds: true,
    });
    expect(declined.recommendations).toEqual([selected.recommendations[1]]);
    expect(declined.preferences.featureIds).toEqual(selected.preferences.featureIds);
    expect(declined.preferences.onboarding).toEqual(selected.preferences.onboarding);

    store.close();
    store = openLocalLedger({ databasePath, seedDemoWorkspace: false });
    app = createApp(auth, store);
    const replayed = await submit({
      needs: ['plan-budget', 'save-for-goal'],
      declinedFeatureIds: ['budgets'],
      includeRuleIds: true,
    });
    expect(replayed.recommendations).toEqual(declined.recommendations);
    const legacy = await submit({ needs: ['plan-budget', 'save-for-goal'] });
    // Exact key sets match the former strict response schema.
    expect(legacy.recommendations).toEqual([
      { featureId: 'goals', reason: declined.recommendations[0].reason },
    ]);
    expect(legacy.preferences.onboarding).toEqual({
      needs: ['plan-budget', 'save-for-goal'],
      step: 3,
      completed: true,
    });
    const get = await app.request(`${base}/preferences`);
    expect(await get.json()).toEqual(legacy.preferences);
    expect(legacy.preferences.featureIds).toEqual(selected.preferences.featureIds);
    const data = await app.request(`${base}/budgets`);
    expect(data.status).toBe(200);
    expect(await data.json()).toEqual([]);
  } finally {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
