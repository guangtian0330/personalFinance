import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WorkspaceFeatureSchema } from '@finpath/contracts';
import { createFeaturePolicy } from '@finpath/core';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { expect, it } from 'vitest';
import { createApp } from '../src/index.ts';

it('M03-01 keeps budget data and API authorization independent of feature visibility', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'finpath-m03-01-'));
  const store = openLocalLedger({
    databasePath: join(directory, 'fixture.sqlite3'),
    seedDemoWorkspace: true,
  });
  const local = createApp(
    { runtime: 'local-node', appEnv: 'development', nodeEnv: 'development', mockAuth: 'true' },
    store,
  );
  const deployed = createApp({ runtime: 'deployed' }, store);
  const url = 'http://127.0.0.1:8787/api/v1/private/budgets';
  try {
    const workspaceId = 'synthetic-local-workspace';
    await store.categories.list(workspaceId);
    await store.budgets.createDraft(workspaceId, 'synthetic-local-developer', 'synthetic-budget', {
      periodType: 'monthly',
      periodStart: '2028-01-01',
      periodEnd: '2028-02-01',
      currency: 'CAD',
      lines: [
        { categoryId: 'default:expense:food', planned: { currency: 'CAD', amountMinor: 70000n } },
      ],
    });
    const before = await local.request(url);
    expect(before.status).toBe(200);
    const persisted = await before.json();
    expect(persisted).toMatchObject([{ id: 'synthetic-budget' }]);

    const policy = createFeaturePolicy();
    const change = policy.setEnabled(policy.defaults(workspaceId), 'budgets', false);
    expect(change.ok).toBe(true);
    expect(
      policy.describe(change.preferences).map((feature) => WorkspaceFeatureSchema.parse(feature)),
    ).toContainEqual({
      featureId: 'budgets',
      status: 'available',
      missingDependencies: [],
    });
    expect(await (await local.request(url)).json()).toEqual(persisted);
    const denied = await deployed.request(url, { headers: { 'X-Workspace-Id': workspaceId } });
    expect(denied.status).toBe(401);
  } finally {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
