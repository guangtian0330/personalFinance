import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { expect, it } from 'vitest';
import { createApp } from '../src/index.ts';

const base = 'http://127.0.0.1:8787/api/v1/private/goals';
const workspace = 'synthetic-local-workspace';
const auth = {
  runtime: 'local-node',
  appEnv: 'development',
  nodeEnv: 'development',
  mockAuth: 'true',
};

it('M04-04 rejects a fourth active goal without committing a lifecycle event', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'finpath-m04-04-'));
  const databasePath = join(directory, 'goals.sqlite3');
  const first = openLocalLedger({ databasePath, seedDemoWorkspace: true });
  const second = openLocalLedger({ databasePath, seedDemoWorkspace: false });
  const app = createApp(auth, first);
  const competingApp = createApp(auth, second);
  async function post(server, path, body) {
    return server.request(base + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }
  async function create(index) {
    const response = await post(app, '', {
      title: `Synthetic goal ${index}`,
      type: index === 1 ? 'composite' : 'simple',
      targetMinor: '300',
      currency: 'CAD',
      deadline: null,
      ...(index === 1
        ? {
            components: [
              { title: 'Part A', targetMinor: '100' },
              { title: 'Part B', targetMinor: '200' },
            ],
          }
        : {}),
    });
    expect(response.status).toBe(201);
    return response.json();
  }
  async function transition(server, goal, to, expectedVersion) {
    return post(server, `/${goal.id}/transition`, {
      to,
      expectedVersion,
      reason: 'Synthetic user decision',
    });
  }

  try {
    const one = await create(1);
    const two = await create(2);
    const three = await create(3);
    const four = await create(4);
    for (const goal of [one, two, three, four]) {
      expect((await transition(app, goal, 'queued', 1)).status).toBe(200);
    }
    for (const goal of [one, two]) {
      expect((await transition(app, goal, 'active', 2)).status).toBe(200);
    }
    const [left, right] = await Promise.all([
      transition(app, three, 'active', 2),
      transition(competingApp, four, 'active', 2),
    ]);
    expect([left.status, right.status].sort()).toEqual([200, 409]);
    const loser = left.status === 409 ? three : four;
    const rejection = left.status === 409 ? left : right;
    expect((await rejection.json()).error.code).toBe('GOAL_ACTIVE_LIMIT');
    expect(await first.goals.get(workspace, loser.id)).toMatchObject({
      state: 'queued',
      version: 2,
    });
    expect(
      (await first.goals.history(workspace, loser.id)).map(({ newState }) => newState),
    ).toEqual(['draft', 'queued']);
    expect((await transition(app, one, 'paused', 3)).status).toBe(200);
    expect((await transition(app, loser, 'active', 2)).status).toBe(200);
    expect((await transition(app, one, 'active', 4)).status).toBe(409);
    expect((await transition(app, two, 'paused', 2)).status).toBe(409);
    expect((await transition(app, two, 'funded', 3)).status).toBe(422);

    const response = await app.request(base);
    expect(response.status).toBe(200);
    const all = await response.json();
    expect(all.filter(({ state }) => state === 'active')).toHaveLength(3);
    expect(all.find(({ id }) => id === one.id)).toMatchObject({
      state: 'paused',
      components: one.components,
    });
    expect(await second.goals.list('synthetic-foreign')).toEqual([]);
    expect((await createApp({ runtime: 'deployed' }, first).request(base)).status).toBe(401);
  } finally {
    second.close();
    first.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
