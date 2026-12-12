import { createReversalTransaction } from '@finpath/core';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { test, expect } from 'vitest';
import { createApp } from '../src/index.ts';

import { memoryAdapter } from 'better-auth/adapters/memory';
import { createSessionHost } from '../src/auth/self-hosted.ts';

test('M09-02 reconciles authenticated ledger through budget, reservation and accepted plan', async () => {
  const workspace = 'space-a',
    actor = 'a',
    at = '2028-01-01T12:00:00.000Z';
  const folder = mkdtempSync(join(tmpdir(), 'finpath-m09-02-'));
  const databasePath = join(folder, 'fixture.sqlite3');
  const store = openLocalLedger({ databasePath, seedDemoWorkspace: false });
  const db = new DatabaseSync(databasePath);
  const origin = 'https://fixture.invalid';

  const database = { user: [], session: [], account: [], verification: [] };
  const securityAudit = [];
  const sessions = createSessionHost({
    origin,
    database: memoryAdapter(database),
    secret: crypto.randomUUID(),
    resolveActiveMembership: store.resolveActiveMembership,
    async deliverReset() {
      throw new Error('Unexpected reset');
    },
  });
  const app = createApp({ runtime: 'deployed', sessions }, { ...store, securityAudit });
  const cookies = {};
  const call = (path, body, cookie = '', key = 'fixture-key') =>
    app.request(`${origin}/api/v1/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        cookie,
        origin,
        'Content-Type': 'application/json',
        'Idempotency-Key': key,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  const request = (id, path, body, key) => call(`private/${path}`, body, cookies[id], key);
  const password = crypto.randomUUID();
  try {
    for (const id of ['a', 'b']) {
      const email = `${id}@fixture.invalid`;
      expect(
        (await call('auth/sign-up/email', { name: 'Synthetic', email, password })).status,
      ).toBe(204);
      const login = await call('auth/sign-in/email', { email, password });
      expect(login.status).toBe(204);
      cookies[id] = login.headers.get('set-cookie').split(';')[0];
      const subject = database.user.find((u) => u.email === email).id;
      const ws = `space-${id}`;
      db.prepare('INSERT INTO users(id,auth_provider_subject) VALUES (?,?)').run(id, subject);
      db.prepare(
        "INSERT INTO workspaces(id,name,reporting_currency,timezone,created_by) VALUES (?,?,'CAD','UTC',?)",
      ).run(ws, ws, id);
      db.prepare("INSERT INTO memberships(workspace_id,user_id,role) VALUES (?,?,'owner')").run(
        ws,
        id,
      );
      for (const kind of ['asset', 'income', 'expense']) {
        const key = `${kind}-${id}`;
        db.prepare(
          "INSERT INTO accounts(workspace_id,id,name,account_kind,currency) VALUES (?,?,?,?,'CAD')",
        ).run(ws, key, key, kind);
      }
      await store.categories.list(ws);
    }
    db.exec("UPDATE accounts SET liquidity_class='liquid' WHERE account_kind='asset'");
    const money = (amountMinor) => ({ currency: 'CAD', amountMinor });
    async function postEntry(key, data) {
      const body = { occurredAt: at, description: 'Synthetic flow', ...data };
      const first = await request(actor, 'transactions', body, key);
      expect(first.status).toBe(201);
      const saved = await first.json();
      expect(await (await request(actor, 'transactions', body, key)).json()).toEqual(saved);
      return store.ledger.getTransaction(workspace, saved.id);
    }
    const income = {
      kind: 'income',
      cashAccountId: 'asset-a',
      incomeAccountId: 'income-a',
      amount: money('530000'),
    };
    expect(
      (
        await request(actor, 'transactions', {
          ...income,
          cashAccountId: 'asset-b',
          occurredAt: at,
          description: 'Synthetic',
        })
      ).status,
    ).toBe(404);
    await postEntry('deposit', income);
    const extra = await postEntry('correction', { ...income, amount: money('100') });
    const { reversal } = createReversalTransaction(
      {
        id: 'reverse-extra',
        actorId: actor,
        workspaceId: workspace,
        occurredAt: '2028-01-02T12:00:00.000Z',
        description: 'Correction',
        original: extra,
        priorTransactions: [extra],
      },
      await store.ledger.listAccounts(workspace),
    );
    await store.ledger.createAtomically(reversal, 'reverse-extra', 'reverse-extra');
    await postEntry('purchase', {
      kind: 'expense',
      amount: money('30000'),
      paymentAccountId: 'asset-a',
      expenseAccountId: 'expense-a',
      categoryId: 'default:expense:groceries',
    });
    const draft = await (
      await request(actor, 'budgets', {
        periodType: 'monthly',
        periodStart: '2028-01-01',
        periodEnd: '2028-02-01',
        currency: 'CAD',
        lines: [{ categoryId: 'default:expense:food', planned: money('50000') }],
      })
    ).json();
    expect(
      (await request(actor, `budgets/${draft.id}/activate`, { expectedVersion: draft.revision }))
        .status,
    ).toBe(200);
    const variance = async () => (await request(actor, `budgets/${draft.id}/variance`)).json();
    expect((await variance()).lines[0].actualMinor).toBe('30000');
    expect(
      (await request(actor, `budgets/${draft.id}/activate`, { expectedVersion: draft.revision }))
        .status,
    ).toBe(200);
    expect(await (await request(actor, 'budgets')).json()).toHaveLength(1);
    const ids = {};
    for (const [id, amountMinor, deadline] of [
      ['car', 1200000n, '2028-12-31'],
      ['trip', 360000n, '2029-06-30'],
      ['retirement', 5000000n, null],
    ]) {
      const created = await request(actor, 'goals', {
        title: id,
        type: 'simple',
        currency: 'CAD',
        targetMinor: String(amountMinor),
        deadline,
      });
      expect(created.status).toBe(201);
      ids[id] = (await created.json()).id;
      const transition = (to, expectedVersion) =>
        request(actor, `goals/${ids[id]}/transition`, {
          to,
          expectedVersion,
          reason: 'Synthetic user decision',
        });
      expect((await transition('queued', 1)).status).toBe(200);
      expect((await transition('active', 2)).status).toBe(200);
      expect((await transition('active', 2)).status).toBe(409);
    }
    const goals = await (await request(actor, 'goals')).json();
    expect(
      goals
        .filter((g) => g.state === 'active')
        .map((g) => g.id)
        .sort(),
    ).toEqual(Object.values(ids).sort());
    const reserve = (groupId, goalId, amountMinor) =>
      store.reservations.commit(workspace, actor, {
        groupId,
        goalId: ids[goalId],
        accountId: 'asset-a',
        amount: money(amountMinor),
        at,
        action: 'reserve',
      });
    await reserve('car-hold', 'car', 300000n);
    const race = await Promise.allSettled([
      reserve('trip-one', 'trip', 200000n),
      reserve('trip-two', 'trip', 200000n),
    ]);
    expect(race.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect(await store.reservations.available(workspace, 'asset-a')).toBe(0n);
    await expect(reserve('over', 'trip', 100n)).rejects.toThrow();
    const baseline = {
      goalIds: Object.values(ids),
      forecastHorizon: 1,
      includeConfirmation: true,
      overrides: {
        goalPolicies: {
          [ids.car]: { importance: 5, delayCost: 5 },
          [ids.trip]: { importance: 1, delayCost: 1 },
        },
        remainderGoalId: ids.retirement,
        cashFlow: {
          asOf: '2028-01-01',
          currency: 'CAD',
          essentialMonthlyOutflow: '250000',
          reserveMonths: 0,
          warningBuffer: '0',
          floorViolationCritical: true,
          committedOutlays: [],
          months: [
            {
              month: '2028-01',
              netReceipts: '500000',
              essentials: '250000',
              mandatoryDebt: '50000',
            },
          ],
        },
      },
    };

    const post = (resource, data) => request(actor, `funding-plans/${resource}`, data);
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
    const ledgerState = () =>
      [
        'accounts',
        'journal_transactions',
        'postings',
        'allocation_events',
        'goals',
        'goal_events',
      ].map((table) => db.prepare(`SELECT * FROM ${table}`).all());

    const snapshot = ledgerState();
    const proposal = await preview(baseline);
    expect(proposal.lines.reduce((sum, line) => sum + BigInt(line.proposedMinor), 0n)).toBe(
      200000n,
    );
    const initial = await confirm(proposal, baseline);
    expect(await confirm(proposal, baseline)).toEqual(initial);
    expect(await (await request(actor, 'funding-plans')).json()).toEqual([initial]);
    expect(ledgerState()).toEqual(snapshot);
    expect((await variance()).lines[0]).toMatchObject({
      actualMinor: '30000',
      varianceMinor: '-20000',
    });
    expect(
      db
        .prepare(
          "SELECT transaction_id,currency,count(*) n,sum(CASE side WHEN 'debit' THEN amount_minor ELSE -amount_minor END) net FROM postings GROUP BY workspace_id, transaction_id,currency",
        )
        .all()
        .map((row) => [row.currency, row.n, row.net]),
    ).toEqual(Array(4).fill(['CAD', 2, 0]));
    expect(
      db
        .prepare(
          "SELECT sum(CASE side WHEN 'debit' THEN amount_minor ELSE -amount_minor END) net FROM postings WHERE workspace_id='space-a' AND account_id='asset-a'",
        )
        .get().net,
    ).toBe(500000);
    expect((await (await request('b', 'transactions')).json()).items).toEqual([]);
  } finally {
    db.close();
    store.close();
    rmSync(folder, { recursive: true, force: true });
  }
}, 20000);
