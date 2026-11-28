import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const workspace = 'synthetic-local-workspace';
const actor = 'synthetic-local-developer';
const housing = 'default:expense:housing';
const food = 'default:expense:food';
const monthly = {
  periodType: 'monthly',
  periodStart: '2028-02-01',
  periodEnd: '2028-03-01',
  currency: 'CAD',
};
const firstActivation = '2028-02-01T12:00:00.000Z';
const nextActivation = '2028-02-02T12:00:00.000Z';

function line(categoryId = housing, amountMinor = 1000n, currency = 'CAD') {
  return { categoryId, planned: { amountMinor, currency } };
}

describe('M02-02 SQLite budget versions', () => {
  let dir;
  let path;
  let store;
  let budgets;

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'finpath-m02-02-'));
    path = join(dir, 'test.sqlite3');
    store = openLocalLedger({ databasePath: path, seedDemoWorkspace: true });
    await store.categories.list(workspace);
    budgets = store.budgets;
  });

  afterEach(() => {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  });

  function create(id, lines = [line()], period = monthly) {
    return budgets.createDraft(workspace, actor, id, { ...period, lines });
  }

  it('activates annual and monthly budgets concurrently and preserves prior version snapshots', async () => {
    await create('annual', [line()], {
      ...monthly,
      periodType: 'annual',
      periodStart: '2028-01-01',
      periodEnd: '2029-01-01',
    });
    await budgets.activate(workspace, 'annual', 1, firstActivation);
    await create('month-1');
    await budgets.replaceDraftLines(workspace, 'month-1', 1, [line(food, 9223372036854775807n)]);
    await budgets.activate(workspace, 'month-1', 2, firstActivation);
    const before = await budgets.get(workspace, 'month-1');
    expect(before).toMatchObject({
      state: 'active',
      version: 1,
      revision: 3,
      lines: [line(food, 9223372036854775807n)],
    });
    await create('month-2');
    await budgets.activate(workspace, 'month-2', 1, nextActivation);
    expect(await budgets.get(workspace, 'month-2')).toMatchObject({
      state: 'active',
      version: 2,
      effectiveAt: nextActivation,
    });
    expect(await budgets.get(workspace, 'annual')).toMatchObject({ state: 'active' });
    expect(await budgets.get(workspace, 'month-1')).toEqual({ ...before, state: 'superseded' });
    await expect(budgets.replaceDraftLines(workspace, 'month-1', 3, [])).rejects.toThrow();
    expect(await budgets.get(workspace, 'month-1')).toEqual({ ...before, state: 'superseded' });

    const reopened = openLocalLedger({ databasePath: path, seedDemoWorkspace: false });
    try {
      expect(await reopened.budgets.get(workspace, 'month-1')).toEqual({
        ...before,
        state: 'superseded',
      });
    } finally {
      reopened.close();
    }
  });

  it('rolls back rejected categories, currency mismatches, and stale writes', async () => {
    await expect(
      create('bad-period', [], { ...monthly, periodEnd: '2028-02-29' }),
    ).rejects.toThrow();
    await expect(create('wrong-currency', [line(housing, 1n, 'JPY')])).rejects.toThrow();
    await expect(create('wrong-flow', [line('default:income:salary')])).rejects.toThrow();
    expect(await budgets.get(workspace, 'wrong-flow')).toBeNull();
    await create('draft');
    const original = await budgets.get(workspace, 'draft');
    await expect(
      budgets.replaceDraftLines(workspace, 'draft', 1, [line('unknown')]),
    ).rejects.toThrow();
    expect(await budgets.get(workspace, 'draft')).toEqual(original);
    await expect(budgets.replaceDraftLines(workspace, 'draft', 2, [])).rejects.toThrow();
    expect(await budgets.get(workspace, 'draft')).toEqual(original);
    expect(await budgets.get('foreign-workspace', 'draft')).toBeNull();
  });

  it('scopes version sequences and activation to the workspace and currency', async () => {
    const native = new DatabaseSync(path);
    try {
      native
        .prepare(
          'INSERT INTO workspaces (id, name, reporting_currency, timezone, created_by) VALUES (?, ?, ?, ?, ?)',
        )
        .run('other-workspace', 'Synthetic other workspace', 'CAD', 'UTC', actor);
    } finally {
      native.close();
    }
    await create('shared-id');
    await create('yen', [line(housing, 10n, 'JPY')], { ...monthly, currency: 'JPY' });
    await expect(
      budgets.createDraft('other-workspace', actor, 'shared-id', {
        ...monthly,
        lines: [line(housing)],
      }),
    ).rejects.toThrow();
    await store.categories.list('other-workspace');
    await budgets.createDraft('other-workspace', actor, 'shared-id', {
      ...monthly,
      lines: [line()],
    });
    await Promise.all([
      budgets.activate(workspace, 'shared-id', 1, firstActivation),
      budgets.activate(workspace, 'yen', 1, firstActivation),
      budgets.activate('other-workspace', 'shared-id', 1, firstActivation),
    ]);
    for (const [tenant, id] of [
      [workspace, 'shared-id'],
      [workspace, 'yen'],
      ['other-workspace', 'shared-id'],
    ]) {
      expect(await budgets.get(tenant, id)).toMatchObject({ state: 'active', version: 1 });
    }
  });

  it('persists line batches atomically even when a later insert chunk fails', async () => {
    const lines = [];
    for (let index = 0; index < 26; index++) {
      const id = `fixture-expense-${index}`;
      await store.categories.create(workspace, id, {
        flowType: 'expense',
        slug: id,
        name: id,
        parentId: null,
      });
      lines.push(line(id, BigInt(index)));
    }
    await create('large-draft', lines);
    const before = await budgets.get(workspace, 'large-draft');
    expect(before.lines).toHaveLength(26);
    await expect(
      budgets.replaceDraftLines(workspace, 'large-draft', 1, [
        ...lines.slice(0, 25),
        line('missing-from-last-batch'),
      ]),
    ).rejects.toThrow();
    expect(await budgets.get(workspace, 'large-draft')).toEqual(before);
  });

  it('prevents an older draft or archived category from displacing the active version', async () => {
    await create('older');
    await create('active');
    await budgets.activate(workspace, 'active', 1, firstActivation);
    await expect(budgets.activate(workspace, 'older', 1, nextActivation)).rejects.toThrow();
    await create('archived-category', [line(food)]);
    await store.categories.archive(workspace, food, firstActivation);
    await expect(
      budgets.activate(workspace, 'archived-category', 1, nextActivation),
    ).rejects.toThrow();
    expect(await budgets.get(workspace, 'active')).toMatchObject({ state: 'active' });
    expect(await budgets.get(workspace, 'older')).toMatchObject({ state: 'draft' });
    expect(await budgets.get(workspace, 'archived-category')).toMatchObject({ state: 'draft' });

    const native = new DatabaseSync(path);
    try {
      const replace = native.prepare(`
        INSERT OR REPLACE INTO budget_versions (
          workspace_id, id, period_type, period_start, period_end, currency, version, created_by
        ) VALUES (?, ?, 'monthly', '2028-02-01', '2028-03-01', 'CAD', ?, ?)
      `);
      expect(() => replace.run(workspace, 'active', 99, actor)).toThrow(/cannot be replaced/);
      expect(() => replace.run(workspace, 'other-id', 2, actor)).toThrow(/cannot be replaced/);
      expect(() => native.exec("DELETE FROM budget_lines WHERE version_id = 'active'")).toThrow();
      expect(() =>
        native.exec("UPDATE budget_lines SET planned_minor = 0 WHERE version_id = 'active'"),
      ).toThrow();
    } finally {
      native.close();
    }
  });
});
