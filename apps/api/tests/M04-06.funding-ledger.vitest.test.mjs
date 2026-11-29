import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createJournalTransaction,
  createReversalTransaction,
  getAccountBalance,
} from '@finpath/core';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { expect, it } from 'vitest';
import { createApp } from '../src/index.ts';

const workspace = 'synthetic-local-workspace';
const actor = 'synthetic-local-developer';
const checking = 'demo-checking-cad';
const savings = 'demo-savings-cad';
const equity = 'demo-opening-equity-cad';
const at = '2028-01-01T12:00:00.000Z';
const money = (amountMinor) => ({ currency: 'CAD', amountMinor });
const url = 'http://127.0.0.1:8787/api/v1/private/transactions';
const auth = {
  runtime: 'local-node',
  appEnv: 'development',
  nodeEnv: 'development',
  mockAuth: 'true',
};

it('M04-06 preserves IT-002/003 invariants through withdrawals, reversals and concurrent writes', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'finpath-m04-06-'));
  const databasePath = join(directory, 'fixture.sqlite3');
  const store = openLocalLedger({ databasePath, seedDemoWorkspace: true });
  const second = openLocalLedger({ databasePath, seedDemoWorkspace: false });
  const app = createApp(auth, store);
  const accounts = await store.ledger.listAccounts(workspace);
  const bank = accounts.find((account) => account.id === checking);
  const destination = accounts.find((account) => account.id === savings);

  function entry(id) {
    return {
      id,
      workspaceId: workspace,
      actorId: actor,
      occurredAt: at,
      description: 'Synthetic journal',
    };
  }
  function funding(
    groupId,
    goalId,
    amountMinor,
    action = 'reserve',
    repo = store.reservations,
    accountId = checking,
  ) {
    return repo.commit(workspace, actor, {
      groupId,
      goalId,
      accountId,
      amount: money(amountMinor),
      at,
      action,
    });
  }
  function transfer(key, amountMinor) {
    return app.request(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
      body: JSON.stringify({
        kind: 'transfer',
        occurredAt: at,
        description: 'Synthetic transfer',
        amount: money(amountMinor),
        fromAccountId: checking,
        toAccountId: savings,
      }),
    });
  }
  async function journalSnapshot() {
    return (await store.ledger.listTransactions(workspace, 20)).items.flatMap(
      (journal) => journal.postings,
    );
  }
  function balance(account, postings) {
    return getAccountBalance(account, postings).amountMinor;
  }

  try {
    for (const id of ['car', 'trip', 'third', 'fourth']) {
      await store.goals.create(
        workspace,
        actor,
        {
          id,
          title: `Synthetic ${id}`,
          goalType: 'simple',
          target: money(500000n),
          deadline: null,
          components: [],
        },
        at,
      );
      await store.goals.transition(workspace, actor, id, 1, 'queued', 'Synthetic queue', at);
    }
    for (const id of ['car', 'trip', 'third']) {
      await store.goals.transition(workspace, actor, id, 2, 'active', 'Synthetic activation', at);
    }
    await expect(
      store.goals.transition(workspace, actor, 'fourth', 2, 'active', 'Synthetic activation', at),
    ).rejects.toThrow();
    expect(await store.goals.get(workspace, 'fourth')).toMatchObject({
      state: 'queued',
      version: 2,
    });

    const opening = createJournalTransaction(
      {
        ...entry('opening'),
        kind: 'opening_balance',
        postings: [
          { accountId: checking, side: 'debit', amount: money(500000n) },
          { accountId: equity, side: 'credit', amount: money(500000n) },
        ],
      },
      accounts,
    );
    await store.ledger.createAtomically(opening, 'opening', 'opening');
    await funding('reserve-car', 'car', 300000n);
    await funding('reserve-trip', 'trip', 200000n);
    const baseline = await journalSnapshot();
    const reservations = await store.reservations.history(workspace, checking);

    // Deliberately credit the protected account before its offsetting debit.
    const noNetWithdrawal = createJournalTransaction(
      {
        ...entry('same-account-correction'),
        kind: 'expense',
        postings: [
          { accountId: checking, side: 'credit', amount: money(1n) },
          { accountId: checking, side: 'debit', amount: money(1n) },
        ],
      },
      accounts,
    );
    await store.ledger.createAtomically(noNetWithdrawal, 'same-account-correction', 'correction');
    const afterCorrection = await journalSnapshot();
    expect(balance(bank, afterCorrection)).toBe(balance(bank, baseline));

    const declined = await transfer('withdrawal', '50000');
    expect(declined.status).toBe(409);
    expect((await declined.json()).error.code).toBe('RESERVATION_SHORTFALL');
    const { reversal } = createReversalTransaction(
      {
        ...entry('opening-reversal'),
        original: opening,
        priorTransactions: [opening],
      },
      accounts,
    );
    await expect(store.ledger.createAtomically(reversal, 'reverse', 'reverse')).rejects.toThrow();
    expect(await store.ledger.findByIdempotencyKey(workspace, 'reverse')).toBeNull();
    expect(await store.ledger.findByIdempotencyKey(workspace, 'withdrawal')).toBeNull();
    expect(await journalSnapshot()).toEqual(afterCorrection);
    expect(await store.reservations.history(workspace, checking)).toEqual(reservations);

    await funding('release-trip', 'trip', 50000n, 'release');
    expect(balance(bank, await journalSnapshot())).toBe(500000n);
    const accepted = await transfer('withdrawal', '50000');
    expect(accepted.status).toBe(201);
    const saved = await accepted.json();
    expect(await (await transfer('withdrawal', '50000')).json()).toEqual(saved);

    await funding('release-car', 'car', 50000n, 'release');
    const [withdrawal, reserve] = await Promise.allSettled([
      transfer('race-transfer', '50000'),
      funding('race-reserve', 'car', 50000n, 'reserve', second.reservations),
    ]);
    expect(withdrawal.status).toBe('fulfilled');
    expect(
      [withdrawal.value.status === 201, reserve.status === 'fulfilled'].filter(Boolean),
    ).toHaveLength(1);
    if (withdrawal.value.status === 409) {
      expect((await withdrawal.value.json()).error.code).toBe('RESERVATION_SHORTFALL');
    }
    expect(await second.reservations.available(workspace, checking)).toBe(0n);
    const after = await journalSnapshot();
    expect(balance(bank, after) + balance(destination, after)).toBe(500000n);
    expect(await second.goals.get(workspace, 'fourth')).toMatchObject({
      state: 'queued',
      version: 2,
    });
  } finally {
    second.close();
    store.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
