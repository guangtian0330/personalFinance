import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { canTransitionGoal, countsAsActiveGoal, GOAL_TRANSITIONS } from '@finpath/core';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { expect, it } from 'vitest';

const workspace = 'synthetic-local-workspace';
const actor = 'synthetic-local-developer';
const at = '2028-01-01T12:00:00.000Z';
const target = { currency: 'CAD', amountMinor: 1200000n };

function draft(id) {
  return {
    id,
    title: 'Synthetic car',
    goalType: 'simple',
    target,
    deadline: '2028-02-29',
    components: [],
  };
}

it('M04-01 defines the confirmed cancellation matrix and terminal states', () => {
  const allowed = Object.keys(GOAL_TRANSITIONS).filter((state) =>
    canTransitionGoal(state, 'cancelled'),
  );
  expect(allowed).toEqual(['draft', 'queued', 'active', 'paused']);
  expect(GOAL_TRANSITIONS.completed).toEqual([]);
  expect(GOAL_TRANSITIONS.cancelled).toEqual([]);
});

it('M04-01 keeps composite components in one currency and persists only legal versioned events', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'finpath-m04-01-'));
  const path = join(directory, 'goals.sqlite3');
  let store = openLocalLedger({ databasePath: path, seedDemoWorkspace: true });
  const composite = {
    ...draft('composite'),
    goalType: 'composite',
    components: [{ id: 'part', title: 'Synthetic component', target }],
  };
  function transition(id, version, to) {
    return store.goals.transition(workspace, actor, id, version, to, 'Synthetic user decision', at);
  }

  try {
    await expect(
      store.goals.create(
        workspace,
        actor,
        {
          ...composite,
          components: [{ ...composite.components[0], target: { ...target, currency: 'JPY' } }],
        },
        at,
      ),
    ).rejects.toThrow();
    await expect(
      store.goals.create(
        workspace,
        actor,
        { ...composite, target: { ...target, amountMinor: 1n } },
        at,
      ),
    ).rejects.toThrow();
    await expect(
      store.goals.create(workspace, 'outside-member', draft('unauthorized'), at),
    ).rejects.toThrow();
    expect(await store.goals.get(workspace, 'unauthorized')).toBeNull();
    expect(await store.goals.get(workspace, 'composite')).toBeNull();

    await store.goals.create(workspace, actor, composite, at);
    await expect(transition('composite', 1, 'active')).rejects.toThrow();
    await transition('composite', 1, 'queued');
    const concurrent = await Promise.allSettled([
      transition('composite', 2, 'active'),
      transition('composite', 2, 'active'),
    ]);
    expect(concurrent.map((item) => item.status).sort()).toEqual(['fulfilled', 'rejected']);
    const active = await store.goals.get(workspace, 'composite');
    expect(active).toEqual({ ...composite, workspaceId: workspace, version: 3, state: 'active' });
    expect([active, ...active.components].filter(countsAsActiveGoal)).toEqual([active]);
    await transition('composite', 3, 'paused');
    await transition('composite', 4, 'active');
    await transition('composite', 5, 'funded');
    await expect(transition('composite', 6, 'cancelled')).rejects.toThrow();
    await transition('composite', 6, 'executing');
    await expect(transition('composite', 7, 'cancelled')).rejects.toThrow();
    await transition('composite', 7, 'completed');
    await expect(transition('composite', 8, 'cancelled')).rejects.toThrow();
    expect(await store.goals.get('synthetic-other', 'composite')).toBeNull();

    const native = new DatabaseSync(path);
    try {
      expect(() =>
        native.exec("UPDATE goal_events SET rationale = 'altered' WHERE version = 2"),
      ).toThrow();
      expect(() => native.exec('DELETE FROM goal_events WHERE version = 2')).toThrow();
      expect(() =>
        native.exec(
          'INSERT OR REPLACE INTO goal_events SELECT * FROM goal_events WHERE version = 2',
        ),
      ).toThrow();
      expect(() => native.exec("UPDATE goals SET state = 'cancelled', version = 9")).toThrow();
    } finally {
      native.close();
    }
    store.close();
    store = openLocalLedger({ databasePath: path, seedDemoWorkspace: false });
    const history = await store.goals.history(workspace, 'composite');
    expect(
      history.map(({ version, priorState, newState }) => [version, priorState, newState]),
    ).toEqual([
      [1, null, 'draft'],
      [2, 'draft', 'queued'],
      [3, 'queued', 'active'],
      [4, 'active', 'paused'],
      [5, 'paused', 'active'],
      [6, 'active', 'funded'],
      [7, 'funded', 'executing'],
      [8, 'executing', 'completed'],
    ]);
    expect(history.every((event) => event.actorId === actor && event.at === at)).toBe(true);
    expect(await store.goals.get(workspace, 'composite')).toMatchObject({
      version: 8,
      state: 'completed',
    });
  } finally {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
