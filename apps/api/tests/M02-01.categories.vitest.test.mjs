import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/index.ts';

describe('M02-01 categories and historical postings', () => {
  let dir;
  let path;
  let store;
  let app;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'finpath-m02-01-'));
    path = join(dir, 'test.sqlite3');
    store = openLocalLedger({ databasePath: path, seedDemoWorkspace: true });
    app = createApp(
      { runtime: 'local-node', appEnv: 'development', nodeEnv: 'development', mockAuth: 'true' },
      store,
    );
  });

  afterEach(() => {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  });

  async function request(path, method = 'GET', body, key) {
    return app.request(`http://127.0.0.1:8787/api/v1/private/${path}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(key ? { 'Idempotency-Key': key } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  async function create(slug, parentId, flowType = 'expense') {
    return request('categories', 'POST', { slug, name: slug, flowType, parentId });
  }

  it('lists the defaults once and rejects invalid trees without partially moving nodes', async () => {
    const first = await (await request('categories')).json();
    const second = await (await request('categories')).json();
    expect(second).toEqual(first);
    expect(first.map((category) => category.flowType)).toEqual(
      expect.arrayContaining(['income', 'expense']),
    );
    expect(first.every((category) => !Object.hasOwn(category, 'workspaceId'))).toBe(true);
    const root = await (await create('custom-root')).json();
    const child = await (await create('custom-child', root.id)).json();
    const leaf = await (await create('custom-leaf', child.id)).json();
    expect((await create('too-deep', leaf.id)).status).toBe(422);
    expect((await create('wrong-flow', root.id, 'income')).status).toBe(422);
    const native = new DatabaseSync(path);
    try {
      native.exec(`
        INSERT INTO workspaces (id, name, reporting_currency, timezone, created_by)
        VALUES ('foreign', 'Synthetic foreign', 'CAD', 'UTC', 'synthetic-local-developer');
        INSERT INTO categories (workspace_id, id, flow_type, slug, name)
        VALUES ('foreign', 'foreign-parent', 'expense', 'foreign-parent', 'Foreign parent');
      `);
    } finally {
      native.close();
    }
    expect((await create('wrong-workspace', 'foreign-parent')).status).toBe(422);
    const cycle = await request(`categories/${root.id}`, 'PATCH', {
      name: 'Cycle',
      parentId: leaf.id,
    });
    expect(cycle.status).toBe(422);
    expect(await (await request('categories')).json()).toContainEqual(root);
  });

  it('upgrades an M01-06 database containing posted amounts and can reopen it', async () => {
    const legacyPath = join(dir, 'legacy.sqlite3');
    const native = new DatabaseSync(legacyPath);
    try {
      for (const file of ['0000_m01_02_base_schema.sql', '0001_m01_04_idempotency.sql']) {
        const url = new URL(`../../../packages/persistence/migrations/${file}`, import.meta.url);
        native.exec(readFileSync(url, 'utf8'));
      }
      native.exec(`
        INSERT INTO users (id) VALUES ('legacy-user');
        INSERT INTO workspaces (id, name, reporting_currency, timezone, created_by)
        VALUES ('legacy-workspace', 'Synthetic upgrade', 'CAD', 'UTC', 'legacy-user');
        INSERT INTO accounts (id, workspace_id, name, account_kind, currency)
        VALUES ('legacy-cash', 'legacy-workspace', 'Cash', 'asset', 'CAD'),
               ('legacy-expense', 'legacy-workspace', 'Expense', 'expense', 'CAD');
        INSERT INTO journal_transactions (id, workspace_id, actor_id, kind, occurred_at, description)
        VALUES ('legacy-posted', 'legacy-workspace', 'legacy-user', 'expense',
                '2026-11-27T12:00:00.000Z', 'Synthetic posted history');
        INSERT INTO postings (id, workspace_id, transaction_id, account_id, side, amount_minor, currency)
        VALUES ('legacy-credit', 'legacy-workspace', 'legacy-posted', 'legacy-cash', 'credit', 1234, 'CAD'),
               ('legacy-debit', 'legacy-workspace', 'legacy-posted', 'legacy-expense', 'debit', 1234, 'CAD');
      `);
    } finally {
      native.close();
    }

    for (let attempt = 0; attempt < 2; attempt++) {
      const migrated = openLocalLedger({ databasePath: legacyPath, seedDemoWorkspace: false });
      try {
        const txn = await migrated.ledger.getTransaction('legacy-workspace', 'legacy-posted');
        expect(txn.postings).toMatchObject([
          { id: 'legacy-credit', side: 'credit', amountMinor: 1234n, currency: 'CAD' },
          { id: 'legacy-debit', side: 'debit', amountMinor: 1234n, currency: 'CAD' },
        ]);
        expect(txn.postings.every((p) => !Object.hasOwn(p, 'categoryId'))).toBe(true);
      } finally {
        migrated.close();
      }
    }
  });

  it('retains archived references and preserves uncategorized requests and idempotency', async () => {
    const { id } = await (await create('fixture-groceries')).json();
    const input = {
      kind: 'expense',
      occurredAt: '2026-11-28T12:00:00.000Z',
      description: 'Synthetic purchase',
      amount: { amountMinor: '1234', currency: 'CAD' },
      expenseAccountId: 'demo-food-cad',
      paymentAccountId: 'demo-checking-cad',
    };
    const original = await request('transactions', 'POST', input, 'synthetic-legacy');
    expect(original.status).toBe(201);
    expect((await original.json()).postings.every((p) => !Object.hasOwn(p, 'categoryId'))).toBe(
      true,
    );
    const categorized = { ...input, categoryId: id };
    const saved = await request('transactions', 'POST', categorized, 'synthetic-classified');
    expect(saved.status).toBe(201);
    const originalResponse = await saved.json();
    expect(originalResponse.postings.filter((p) => p.categoryId)).toEqual([
      expect.objectContaining({ categoryId: id, accountId: 'demo-food-cad' }),
    ]);
    const archived = await request(`categories/${id}/archive`, 'POST');
    expect(archived.status).toBe(200);
    const archivedCategory = await archived.json();
    expect(archivedCategory.archivedAt).toBeTypeOf('string');
    expect(await (await request('categories')).json()).toContainEqual(archivedCategory);
    expect((await request('transactions', 'POST', categorized, 'synthetic-rejected')).status).toBe(
      422,
    );
    expect(
      await (await request('transactions', 'POST', categorized, 'synthetic-classified')).json(),
    ).toEqual(originalResponse);
    const { items } = await (await request('transactions')).json();
    expect(items).toHaveLength(2);
    expect(items).toContainEqual(originalResponse);
  });
});
