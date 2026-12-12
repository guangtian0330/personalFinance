import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test, expect, vi } from 'vitest';
import { openLocalLedger } from '../../packages/persistence/dist/local-sqlite.js';
import { createApp } from '../../apps/api/src/index.ts';

const free = {
  cpuMs: 10,
  queries: 50,
  requests: 100000,
  reads: 5000000,
  writes: 100000,
  bytes: 500000000,
};
function screen(metric, value) {
  return value > free[metric] ? 'over' : value === free[metric] ? 'at' : 'below';
}
test('M09-03 advisory capacity boundaries', () => {
  for (const [metric, limit] of Object.entries(free)) {
    expect([limit - 1, limit, limit + 1].map((x) => screen(metric, x))).toEqual([
      'below',
      'at',
      'over',
    ]);
  }
});

test('M09-03 bounded synthetic API profile', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'finpath-perf-'));
  const databasePath = join(dir, 'profile.sqlite');
  const store = openLocalLedger({ databasePath, seedDemoWorkspace: true });
  const db = new DatabaseSync(databasePath);
  const app = createApp({ runtime: 'local-node', appEnv: 'development', mockAuth: 'true' }, store);
  const request = (path, data, key = 'profile') =>
    app.request(`http://127.0.0.1:8787/api/v1/private/${path}`, {
      method: data ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
      ...(data ? { body: JSON.stringify(data) } : {}),
    });
  const samples = [];
  const prepared = vi.spyOn(DatabaseSync.prototype, 'prepare');
  async function measure(label, work) {
    const before = prepared.mock.calls.length;
    const start = performance.now();
    const cpu = process.cpuUsage();
    const results = await work();
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual(
      label === 'mixed'
        ? [200, 200, 200, 200, 200, 200, 200, 404]
        : label === 'activation'
          ? [200, 409]
          : Array(results.length).fill(label === 'income' ? 201 : 200),
    );
    const texts = await Promise.all(results.map((r) => r.text()));
    const elapsed = performance.now() - start;
    const { user, system } = process.cpuUsage(cpu);
    const queries = prepared.mock.calls.length - before;
    const cpuMs = (user + system) / 1000;
    samples.push([
      label,
      results.length,
      Number(elapsed.toFixed(3)),
      cpuMs,
      queries,
      texts.reduce((n, s) => n + Buffer.byteLength(s), 0),
      results.map((r) => r.status),
      results.length === 1 ? screen('cpuMs', cpuMs) : null,
      results.length === 1 ? screen('queries', queries) : null,
    ]);
    return texts.map((s) => JSON.parse(s));
  }
  try {
    db.exec(
      "INSERT INTO users(id) VALUES('other'); INSERT INTO workspaces(id,name,reporting_currency,timezone,created_by) VALUES('other','Other','CAD','UTC','other'); INSERT INTO accounts(workspace_id,id,name,account_kind,currency) VALUES('other','foreign-asset','Foreign','asset','CAD')",
    );
    const income = {
      kind: 'income',
      amount: { currency: 'CAD', amountMinor: '10000' },
      occurredAt: '2028-01-01T12:00:00Z',
      description: 'Synthetic profile',
      cashAccountId: 'demo-checking-cad',
      incomeAccountId: 'demo-salary-cad',
    };
    for (let i = 0; i < 120; i++) {
      const [saved] = await measure('income', () =>
        Promise.all([request('transactions', income, `profile-${i}`)]),
      );
      expect(saved.id).toBeTruthy();
    }
    const page = () => request('transactions?pageSize=25');
    for (const concurrency of [1, 8]) {
      for (let run = 0; run < 3; run++) {
        const pages = await measure('page', () =>
          Promise.all(Array.from({ length: concurrency }, page)),
        );
        for (const p of pages) expect(p.items).toHaveLength(25);
      }
    }
    const [denied] = await measure('mixed', () =>
      Promise.all([
        request('transactions', { ...income, cashAccountId: 'foreign-asset' }, 'foreign'),
        ...Array.from({ length: 7 }, page),
      ]),
    );
    expect(denied.error.code).toBe('NOT_FOUND');
    const ids = [];
    const transition = (id, to, expectedVersion) =>
      request(`goals/${id}/transition`, { to, expectedVersion, reason: 'Synthetic profile' });
    for (let i = 0; i < 4; i++) {
      const { id } = await (
        await request('goals', {
          title: `Goal ${i}`,
          type: 'simple',
          targetMinor: '1500000',
          currency: 'CAD',
          deadline: '2028-12-31',
        })
      ).json();
      ids.push(id);
      expect((await transition(id, 'queued', 1)).status).toBe(200);
      if (i < 2) expect((await transition(id, 'active', 2)).status).toBe(200);
    }
    const race = await measure('activation', () =>
      Promise.all(ids.slice(2).map((id) => transition(id, 'active', 2))),
    );
    expect(race.filter((g) => g.error?.code === 'GOAL_ACTIVE_LIMIT')).toHaveLength(1);
    const goalIds = (await (await request('goals')).json())
      .filter((g) => g.state === 'active')
      .map((g) => g.id);
    expect(goalIds).toHaveLength(3);
    const cashFlow = {
      asOf: '2028-01-01',
      currency: 'CAD',
      essentialMonthlyOutflow: '250000',
      reserveMonths: 0,
      warningBuffer: '0',
      floorViolationCritical: true,
      committedOutlays: [],
      months: Array.from({ length: 12 }, (_, i) => ({
        month: `2028-${String(i + 1).padStart(2, '0')}`,
        netReceipts: '500000',
        essentials: '250000',
        mandatoryDebt: '50000',
      })),
    };
    for (let i = 0; i < 5; i++) {
      const [plan] = await measure('forecast', () =>
        Promise.all([
          request('funding-plans/preview', {
            goalIds,
            forecastHorizon: 12,
            overrides: {
              cashFlow,
              goalPolicies: Object.fromEntries(
                goalIds.map((id) => [id, { importance: 3, delayCost: 3 }]),
              ),
            },
          }),
        ]),
      );
      for (const { month } of cashFlow.months) {
        const rows = plan.lines.filter((l) => l.month === month);
        expect(rows.map((l) => l.goalId).sort()).toEqual([...goalIds].sort());
        expect(rows.reduce((n, l) => n + BigInt(l.proposedMinor), 0n)).toBeLessThanOrEqual(200000n);
      }
    }
    expect(
      db
        .prepare(
          "SELECT transaction_id FROM postings GROUP BY workspace_id, transaction_id,currency HAVING count(*)=2 AND sum(CASE side WHEN 'debit' THEN amount_minor ELSE -amount_minor END)=0",
        )
        .all(),
    ).toHaveLength(120);
    expect(db.prepare('SELECT count(*) n FROM postings').get().n).toBe(240);
    const bytes =
      db.prepare('PRAGMA page_count').get().page_count *
      db.prepare('PRAGMA page_size').get().page_size;
    console.log(
      `FINPATH_PROFILE ${JSON.stringify({ node: process.version, platform: process.platform, bytes, samples })}`,
    );
  } finally {
    prepared.mockRestore();
    db.close();
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
}, 90000);
