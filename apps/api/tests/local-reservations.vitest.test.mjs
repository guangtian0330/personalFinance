import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { expect, test } from 'vitest';
import { createApp } from '../src/index.ts';
test('local allocations: scoped previews, atomic replay, stale rejection, release and reassignment', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'local-hold-'));
  const store = openLocalLedger({
    databasePath: join(dir, 'local.sqlite'),
    seedDemoWorkspace: true,
  });
  try {
    const app = createApp(
      { runtime: 'local-node', appEnv: 'development', mockAuth: 'true' },
      store,
    );
    const send = (path, data) =>
      app.request(
        'http://127.0.0.1:8787/api/v1/private/' + path,
        data
          ? {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Idempotency-Key': crypto.randomUUID(),
              },
              body: JSON.stringify(data),
            }
          : {},
      );
    const post = async (path, data) => {
      const r = await send(path, data);
      expect(r.ok, path + ': ' + r.status).toBe(true);
      return r.json();
    };
    const { id: sourceAccountId } = await post('accounts', {
      kind: 'asset',
      name: 'Synthetic',
      currency: 'CAD',
      openingMinor: '1000',
      liquidityClass: 'liquid',
    });
    const create = async (title) => {
      const { id } = await post('goals', {
        title,
        type: 'simple',
        targetMinor: '2000',
        currency: 'CAD',
        deadline: null,
      });
      for (const [to, expectedVersion] of [
        ['queued', 1],
        ['active', 2],
      ])
        await post('goals/' + id + '/transition', { to, expectedVersion, reason: 'Fixture' });
      return id;
    };
    const goalId = await create('First'),
      destinationGoalId = await create('Second');
    const input = {
      sourceAccountId,
      goalId,
      action: 'reserve',
      amountMinor: '700',
      confirmable: true,
    };
    const preview = 'goal-allocations/preview',
      confirm = 'goal-allocations/confirm';
    expect((await send(preview, { ...input, goalId: 'foreign' })).status).toBe(404);
    const check = async (mods = {}) => post(preview, { ...input, ...mods });
    const restricted = await post('accounts', {
      kind: 'asset',
      name: 'Restricted',
      currency: 'CAD',
      openingMinor: '1000',
      liquidityClass: 'restricted',
    });
    expect(await check({ sourceAccountId: restricted.id })).toMatchObject({
      available: '0',
      reason: 'ineligible',
      confirmation: null,
    });
    expect(
      (await post('goal-allocations/' + restricted.id + '/' + goalId + '/totals')).available,
    ).toBe('0');
    const first = await check(),
      stale = await check({ amountMinor: '100' });
    expect(first.available).toBe('1000');
    const result = await post(confirm, first.confirmation);
    expect(await post(confirm, first.confirmation)).toEqual(result);
    expect((await send(confirm, stale.confirmation)).status).toBe(409);
    expect(await check()).toMatchObject({
      reserved: '700',
      available: '300',
      shortfall: '400',
      confirmation: null,
    });
    expect((await check({ action: 'release', amountMinor: '900' })).shortfall).toBe('200');
    const move = await check({ action: 'reassign', amountMinor: '300', destinationGoalId });
    expect((await post(confirm, move.confirmation)).map((x) => x.action)).toEqual([
      'release',
      'reserve',
    ]);
    const release = await check({ action: 'release', amountMinor: '400' });
    await post(confirm, release.confirmation);
    expect(
      await post('goal-allocations/' + sourceAccountId + '/' + destinationGoalId + '/totals'),
    ).toEqual({ available: '700', reserved: '300', goalReserved: '300' });
    expect(readdirSync(join(dir, 'backups')).length).toBeGreaterThanOrEqual(4);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
