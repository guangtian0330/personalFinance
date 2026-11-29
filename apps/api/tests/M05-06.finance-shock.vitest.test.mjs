import { createJournalTransaction } from '@finpath/core';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { expect, test } from 'vitest';
import { createApp } from '../src/index.ts';

const workspace = 'synthetic-local-workspace';
const actor = 'synthetic-local-developer';
const auth = {
  runtime: 'local-node',
  appEnv: 'development',
  nodeEnv: 'development',
  mockAuth: 'true',
};
const at = '2027-12-31T12:00:00.000Z';
const url = 'http://127.0.0.1:8787/api/v1/private/funding-plans';

test('IT-004 shock leaves plans and ledger unchanged until confirmed and replays after relaunch', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'finpath-it004-'));
  const databasePath = join(directory, 'fixture.sqlite3');
  let store = openLocalLedger({ databasePath, seedDemoWorkspace: true });
  let app = createApp(auth, store);
  const db = new DatabaseSync(databasePath);
  const baseline = {
    goalIds: ['car', 'trip', 'retirement'],
    forecastHorizon: 1,
    includeConfirmation: true,
    overrides: {
      goalPolicies: { car: { importance: 5, delayCost: 5 }, trip: { importance: 1, delayCost: 1 } },
      remainderGoalId: 'retirement',
      cashFlow: {
        asOf: '2028-01-01',
        currency: 'CAD',
        essentialMonthlyOutflow: '250000',
        reserveMonths: 0,
        warningBuffer: '0',
        floorViolationCritical: true,
        committedOutlays: [],
        months: [
          { month: '2028-01', netReceipts: '500000', essentials: '250000', mandatoryDebt: '50000' },
        ],
      },
    },
  };
  const shock = structuredClone(baseline);
  shock.overrides.cashFlow.months[0].netReceipts = '400000';
  const post = (resource, data) =>
    app.request(`${url}/${resource}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  async function preview(input) {
    const result = await post('preview', input);
    expect(result.status).toBe(200);
    return result.json();
  }
  async function confirm(proposal, previewRequest) {
    const { expectedVersion, planId } = proposal.confirmation;
    const result = await post(`${planId}/confirm`, {
      expectedVersion,
      previewRequest,
      inputsHash: proposal.inputsHash,
    });
    expect(result.status).toBe(200);
    return result.json();
  }
  const history = async () => (await app.request(url)).json();
  const amounts = (proposal) =>
    Object.fromEntries(proposal.lines.map(({ goalId, proposedMinor }) => [goalId, proposedMinor]));
  const ledgerState = () =>
    [
      'accounts',
      'journal_transactions',
      'postings',
      'allocation_events',
      'goals',
      'goal_events',
    ].map((table) => db.prepare(`SELECT * FROM ${table}`).all());

  try {
    for (const [id, amountMinor, deadline] of [
      ['car', 1200000n, '2028-12-31'],
      ['trip', 360000n, '2029-06-30'],
      ['retirement', 5000000n, null],
    ]) {
      await store.goals.create(
        workspace,
        actor,
        {
          id,
          title: id,
          goalType: 'simple',
          deadline,
          target: { currency: 'CAD', amountMinor },
          components: [],
        },
        at,
      );
      await store.goals.transition(workspace, actor, id, 1, 'queued', 'Synthetic fixture', at);
      await store.goals.transition(workspace, actor, id, 2, 'active', 'Synthetic fixture', at);
    }
    const restrictedAmount = { currency: 'CAD', amountMinor: 900000n };
    const opening = createJournalTransaction(
      {
        id: 'synthetic-restricted-opening',
        workspaceId: workspace,
        actorId: actor,
        kind: 'opening_balance',
        occurredAt: at,
        description: 'Synthetic opening',
        postings: [
          { accountId: 'demo-savings-cad', side: 'debit', amount: restrictedAmount },
          { accountId: 'demo-opening-equity-cad', side: 'credit', amount: restrictedAmount },
        ],
      },
      await store.ledger.listAccounts(workspace),
    );
    await store.ledger.createAtomically(opening, 'synthetic-opening', 'synthetic-opening');
    db.prepare(
      "UPDATE accounts SET liquidity_class = 'restricted' WHERE workspace_id = ? AND id = ?",
    ).run(workspace, 'demo-savings-cad');
    const facts = ledgerState();

    const proposal = await preview(baseline);
    expect(amounts(proposal)).toEqual({ car: '100000', trip: '20000', retirement: '80000' });
    expect(await history()).toEqual([]);
    const initial = await confirm(proposal, baseline);

    const reduced = await preview(shock);
    expect(amounts(reduced)).toEqual({ car: '100000', trip: '0', retirement: '0' });
    expect(reduced.lines.find(({ goalId }) => goalId === 'trip').reasonCodes).toEqual(
      expect.arrayContaining(['FUNDING_SHORTFALL', 'PAUSE_CANDIDATE']),
    );
    expect(await history()).toEqual([initial]);
    expect(ledgerState()).toEqual(facts);
    expect(await store.reservations.available(workspace, 'demo-savings-cad')).toBe(900000n);
    expect(
      (await store.reservations.fundingPlanSnapshot(workspace, 'CAD')).availableByAccount.has(
        'demo-savings-cad',
      ),
    ).toBe(false);

    store.close();
    store = openLocalLedger({ databasePath, seedDemoWorkspace: false });
    app = createApp(auth, store);
    expect(await preview({ ...shock, goalIds: [...shock.goalIds].reverse() })).toEqual(reduced);
    expect(await history()).toEqual([initial]);
    const accepted = await confirm(reduced, shock);
    expect(accepted).toMatchObject({
      revision: 2,
      acceptedBy: actor,
      proposal: {
        version: '1.0.0',
        algorithmId: 'GOAL_ALLOC_RULES',
        inputsHash: reduced.inputsHash,
      },
    });
    expect(await history()).toEqual([accepted, initial]);
    expect(ledgerState()).toEqual(facts);

    store.close();
    store = openLocalLedger({ databasePath, seedDemoWorkspace: false });
    app = createApp(auth, store);
    expect(await history()).toEqual([accepted, initial]);
    expect(await confirm(reduced, shock)).toEqual(accepted);
    expect(ledgerState()).toEqual(facts);
  } finally {
    db.close();
    store.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
