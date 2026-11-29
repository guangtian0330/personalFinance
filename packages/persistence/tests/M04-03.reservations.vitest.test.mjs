import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createJournalTransaction, getAccountBalance } from '@finpath/core';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { expect, it } from 'vitest';

const workspace = 'synthetic-local-workspace';
const actor = 'synthetic-local-developer';
const accountId = 'demo-checking-cad';
const equity = 'demo-opening-equity-cad';
const at = '2028-01-01T12:00:00.000Z';
const money = (amountMinor) => ({ amountMinor, currency: 'CAD' });

it('M04-03 reserves 3,000 and 2,000 from 5,000 with atomic linked events and no ledger movement', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'finpath-m04-03-'));
  const path = join(directory, 'fixture.sqlite3');
  let store = openLocalLedger({ databasePath: path, seedDemoWorkspace: true });
  const accounts = await store.ledger.listAccounts(workspace);
  const source = accounts.find((account) => account.id === accountId);

  function commit(groupId, goalId, amountMinor, action = 'reserve', options = {}) {
    return store.reservations.commit(workspace, actor, {
      groupId,
      accountId,
      goalId,
      amount: money(amountMinor),
      at,
      action,
      ...options,
    });
  }
  async function activeGoal(id, amount = 500000n) {
    await store.goals.create(
      workspace,
      actor,
      {
        id,
        title: `Synthetic ${id}`,
        goalType: 'simple',
        target: money(amount),
        deadline: null,
        components: [],
      },
      at,
    );
    await store.goals.transition(workspace, actor, id, 1, 'queued', 'Synthetic queue', at);
    await store.goals.transition(workspace, actor, id, 2, 'active', 'Synthetic activation', at);
  }

  try {
    for (const id of ['car', 'trip']) await activeGoal(id);
    const opening = createJournalTransaction(
      {
        id: 'opening',
        workspaceId: workspace,
        actorId: actor,
        kind: 'opening_balance',
        occurredAt: at,
        description: 'Synthetic opening',
        postings: [
          { accountId, side: 'debit', amount: money(500000n) },
          { accountId: equity, side: 'credit', amount: money(500000n) },
        ],
      },
      accounts,
    );
    await store.ledger.createAtomically(opening, 'opening', 'opening');
    const before = await store.ledger.listTransactions(workspace, 20);
    await commit('reserve-car', 'car', 300000n);
    await commit('reserve-trip', 'trip', 200000n);
    await expect(commit('extra', 'trip', 100n)).rejects.toThrow();
    await expect(commit('too-much-release', 'trip', 200001n, 'release')).rejects.toThrow();
    await expect(
      commit('restricted', 'trip', 100n, 'reserve', { accountId: 'demo-card-cad' }),
    ).rejects.toThrow();

    const prior = await store.reservations.history(workspace, accountId);
    await expect(
      commit('invalid-pair', 'trip', 50000n, 'reassign', { destinationGoalId: 'missing' }),
    ).rejects.toThrow();
    expect(await store.reservations.history(workspace, accountId)).toEqual(prior);
    const linked = await commit('reassign', 'trip', 50000n, 'reassign', {
      destinationGoalId: 'car',
    });
    expect(linked.map(({ groupId, action, goalId }) => [groupId, action, goalId])).toEqual([
      ['reassign', 'release', 'trip'],
      ['reassign', 'reserve', 'car'],
    ]);
    expect(
      await commit('reassign', 'trip', 50000n, 'reassign', { destinationGoalId: 'car' }),
    ).toEqual(linked);
    await expect(
      commit('reassign', 'trip', 60000n, 'reassign', { destinationGoalId: 'car' }),
    ).rejects.toThrow();
    await commit('release', 'car', 20000n, 'release');
    const dice = await Promise.allSettled([
      commit('race-1', 'car', 20000n),
      commit('race-2', 'trip', 20000n),
    ]);
    expect(dice.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);

    const after = await store.ledger.listTransactions(workspace, 20);
    expect(after).toEqual(before);
    expect(
      getAccountBalance(
        source,
        after.items.flatMap((item) => item.postings),
      ),
    ).toEqual(money(500000n));
    expect(await store.reservations.history('synthetic-foreign', accountId)).toEqual([]);
    const persisted = await store.reservations.history(workspace, accountId);
    expect(persisted).toHaveLength(6);
    const native = new DatabaseSync(path);
    try {
      expect(() => native.exec('DELETE FROM allocation_events')).toThrow();
      expect(() => native.exec('UPDATE allocation_events SET amount_minor = 1')).toThrow();
      expect(() =>
        native.exec('INSERT OR REPLACE INTO allocation_events SELECT * FROM allocation_events'),
      ).toThrow();
      native
        .prepare("UPDATE memberships SET role = 'viewer' WHERE workspace_id = ? AND user_id = ?")
        .run(workspace, actor);
      await expect(commit('reserve-car', 'car', 300000n)).rejects.toThrow();
      expect(await store.reservations.history(workspace, accountId)).toEqual(persisted);
      native
        .prepare("UPDATE memberships SET role = 'owner' WHERE workspace_id = ? AND user_id = ?")
        .run(workspace, actor);
    } finally {
      native.close();
    }
    store.close();
    store = openLocalLedger({ databasePath: path, seedDemoWorkspace: false });
    expect(await store.reservations.history(workspace, accountId)).toEqual(persisted);
    const large = 6000000000000000000n;
    const largeAccount = 'demo-savings-cad';
    await activeGoal('large', large);
    for (const [id, side] of [
      ['large-one', 'debit'],
      ['large-two', 'debit'],
      ['large-offset', 'credit'],
    ]) {
      const txn = createJournalTransaction(
        {
          id,
          workspaceId: workspace,
          actorId: actor,
          kind: 'opening_balance',
          occurredAt: at,
          description: 'Synthetic high-value replay',
          postings: [
            { accountId: largeAccount, side, amount: money(large) },
            {
              accountId: equity,
              side: side === 'debit' ? 'credit' : 'debit',
              amount: money(large),
            },
          ],
        },
        accounts,
      );
      await store.ledger.createAtomically(txn, id, id);
    }
    await commit('large-reservation', 'large', large, 'reserve', { accountId: largeAccount });
    await expect(
      commit('large-extra', 'large', 1n, 'reserve', { accountId: largeAccount }),
    ).rejects.toThrow();
  } finally {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
