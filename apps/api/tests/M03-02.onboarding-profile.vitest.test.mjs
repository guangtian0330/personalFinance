import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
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

it('M03-02 persists optional profile progress, prevents stale edits, and authenticates requests', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'finpath-m03-02-'));
  const path = join(directory, 'fixture.sqlite3');
  let store = openLocalLedger({ databasePath: path, seedDemoWorkspace: true });
  let app = createApp(auth, store);

  async function get() {
    const response = await app.request(`${base}/preferences`);
    expect(response.status).toBe(200);
    return response.json();
  }

  function save(body, revision) {
    return app.request(`${base}/onboarding`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'If-Match': `"${revision}"` },
      body: JSON.stringify(body),
    });
  }

  try {
    const initial = await get();
    expect(initial).toMatchObject({
      onboarding: { needs: [], step: 1, completed: false },
      revision: 0,
    });
    const skip = await save({ needs: [] }, 0);
    expect(skip.status).toBe(200);
    expect((await skip.json()).preferences.onboarding).toEqual({
      needs: [],
      step: 3,
      completed: true,
    });
    expect((await save({ needs: [], householdScope: 'individual' }, 0)).status).toBe(409);
    expect((await save({ needs: [], identity: 'synthetic-unsupported-field' }, 1)).status).toBe(
      400,
    );

    const partial = {
      needs: ['plan-budget'],
      step: 2,
      completed: false,
      householdScope: 'individual',
    };
    expect((await save(partial, 1)).status).toBe(200);
    store.close();
    store = openLocalLedger({ databasePath: path, seedDemoWorkspace: false });
    app = createApp(auth, store);
    expect(await get()).toEqual({ ...initial, onboarding: partial, revision: 2 });
    expect((await save({ needs: [], step: 3, completed: true }, 2)).status).toBe(200);
    expect((await get()).onboarding).toEqual({ needs: [], step: 3, completed: true });
    const native = new DatabaseSync(path);
    try {
      native.exec(`
        INSERT INTO users (id) VALUES ('synthetic-second-actor');
        INSERT INTO memberships (workspace_id, user_id, role, status)
        VALUES ('synthetic-local-workspace', 'synthetic-second-actor', 'viewer', 'active');
      `);
      const tenant = 'synthetic-local-workspace';
      expect(await store.onboarding.read(tenant, 'synthetic-second-actor')).toMatchObject({
        revision: 0,
        progressJson: null,
      });
      native.exec(
        "UPDATE memberships SET status = 'inactive' WHERE user_id = 'synthetic-second-actor'",
      );
      expect(await store.onboarding.read(tenant, 'synthetic-second-actor')).toBeNull();
      expect(await store.onboarding.save(tenant, 'synthetic-second-actor', '{}', 0)).toBe(false);
    } finally {
      native.close();
    }
    const denied = await createApp({ runtime: 'deployed' }, store).request(`${base}/preferences`, {
      headers: { 'X-Workspace-Id': 'synthetic-local-workspace' },
    });
    expect(denied.status).toBe(401);
  } finally {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
