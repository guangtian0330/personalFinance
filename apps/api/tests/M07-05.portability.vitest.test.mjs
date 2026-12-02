import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { BackupV1Schema } from '@finpath/contracts';
import { createJournalTransaction } from '@finpath/core';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { expect, test, vi } from 'vitest';
import { createApp } from '../src/index.ts';

const workspace = 'synthetic-local-workspace';
const actor = 'synthetic-local-developer';
const checking = 'demo-checking-cad';
const savings = 'demo-savings-cad';
const card = 'demo-card-cad';
const equity = 'demo-opening-equity-cad';
const groceries = 'default:expense:groceries';
const food = 'demo-food-cad';
const yearStart = '2028-01-01';
const yearEnd = '2028-12-31';
const at = '2028-01-15T12:00:00.000Z';
const root = 'http://127.0.0.1:8787/api/v1/private';
const auth = {
  runtime: 'local-node',
  appEnv: 'development',
  nodeEnv: 'development',
  mockAuth: 'true',
};
const money = (amountMinor, currency = 'CAD') => ({ amountMinor, currency });
const posting = (accountId, side, amountMinor, currency) => ({
  accountId,
  side,
  amount: money(amountMinor, currency),
});

async function json(app, path, body, status = 200) {
  const init =
    body === undefined
      ? undefined
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        };
  const response = await app.request(`${root}${path}`, init);
  expect(response.status, path).toBe(status);
  return response.json();
}

// Used exclusively by the synthetic acceptance test. Fixture records replay in
// dependency order into the isolated migrated target with constraints enabled.
function restoreFixture(target, backup) {
  target.exec('PRAGMA foreign_keys = ON');
  target.exec('BEGIN IMMEDIATE');
  try {
    const occupied = target.prepare('SELECT 1 FROM accounts WHERE workspace_id = ? LIMIT 1');
    if (occupied.get(workspace)) throw new Error('Synthetic target is occupied');
    const account = target.prepare(
      'INSERT INTO accounts (id, workspace_id, name, account_kind, currency, liquidity_class, archived_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    );
    for (const row of backup.accounts)
      account.run(
        row.id,
        workspace,
        row.name,
        row.kind,
        row.currency,
        row.liquidityClass,
        row.archivedAt,
        row.createdAt,
      );

    const category = target.prepare(
      'INSERT INTO categories (workspace_id, id, parent_id, flow_type, slug, name, archived_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    );
    const pending = new Map(backup.categories.map((row) => [row.id, row]));
    while (pending.size > 0) {
      const count = pending.size;
      for (const [id, row] of pending) {
        if (pending.has(row.parentId)) continue;
        category.run(workspace, id, row.parentId, row.flowType, row.slug, row.name, row.archivedAt);
        pending.delete(id);
      }
      if (pending.size === count) throw new Error('Synthetic category cycle');
    }

    const journal = target.prepare(
      'INSERT INTO journal_transactions (workspace_id, id, actor_id, kind, occurred_at, status, description, reversal_of_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );
    const post = target.prepare(
      'INSERT INTO postings (id, workspace_id, transaction_id, account_id, side, category_id, amount_minor, currency) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    );
    for (const row of backup.journals) {
      journal.run(
        workspace,
        row.id,
        row.actorId,
        row.kind,
        row.occurredAt,
        row.status,
        row.description,
        row.reversalOfId,
        row.createdAt,
      );
      for (const item of row.postings) {
        post.run(
          item.id,
          workspace,
          row.id,
          item.accountId,
          item.side,
          item.categoryId ?? null,
          BigInt(item.amount.amountMinor),
          item.amount.currency,
        );
      }
    }

    const budget = target.prepare(
      'INSERT INTO budget_versions (workspace_id, id, period_type, period_start, period_end, currency, version, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    );
    const budgetLine = target.prepare(
      'INSERT INTO budget_lines (workspace_id, version_id, category_id, planned_minor) VALUES (?, ?, ?, ?)',
    );
    const activate = target.prepare(
      "UPDATE budget_versions SET state = 'active', effective_at = ?, revision = ? WHERE workspace_id = ? AND id = ?",
    );
    for (const row of backup.budgets) {
      budget.run(
        workspace,
        row.id,
        row.periodType,
        row.periodStart,
        row.periodEnd,
        row.currency,
        row.version,
        row.createdBy,
      );
      for (const line of row.lines)
        budgetLine.run(workspace, row.id, line.categoryId, BigInt(line.planned.amountMinor));
      if (row.state === 'active') activate.run(row.effectiveAt, row.revision, workspace, row.id);
    }

    const goal = target.prepare(
      'INSERT INTO goals (workspace_id, id, title, goal_type, currency, target_minor, deadline) VALUES (?, ?, ?, ?, ?, ?, ?)',
    );
    const component = target.prepare(
      'INSERT INTO goal_components (workspace_id, goal_id, id, title, amount_minor) VALUES (?, ?, ?, ?, ?)',
    );
    const event = target.prepare(
      'INSERT INTO goal_events (workspace_id, goal_id, version, actor_id, prior_state, new_state, rationale, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    );
    for (const row of backup.goals) {
      goal.run(
        workspace,
        row.id,
        row.title,
        row.type,
        row.currency,
        BigInt(row.targetMinor),
        row.deadline,
      );
      for (const item of row.components)
        component.run(workspace, row.id, item.id, item.title, BigInt(item.targetMinor));
      for (const item of row.events)
        event.run(
          workspace,
          row.id,
          item.version,
          item.actorId,
          item.priorState,
          item.newState,
          item.reason,
          item.at,
        );
    }
    const allocation = target.prepare(
      'INSERT INTO allocation_events (workspace_id, event_group_id, ordinal, source_account_id, goal_id, actor_id, action, amount_minor, currency, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );
    for (const row of backup.allocations)
      allocation.run(
        workspace,
        row.groupId,
        row.ordinal,
        row.accountId,
        row.goalId,
        row.actorId,
        row.action,
        BigInt(row.amountMinor),
        row.currency,
        row.at,
      );
    target.exec('COMMIT');
  } catch (error) {
    target.exec('ROLLBACK');
    throw error;
  }
}

test('IT-001/006/008 reconcile annual reports and a clean SQLite restore without conflating FX and savings', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'finpath-m07-05-'));
  const sourcePath = join(dir, 'source.sqlite3');
  const targetPath = join(dir, 'restored.sqlite3');
  const source = openLocalLedger({ databasePath: sourcePath, seedDemoWorkspace: true });
  const restored = openLocalLedger({ databasePath: targetPath, seedDemoWorkspace: false });
  const sourceDb = new DatabaseSync(sourcePath);
  const targetDb = new DatabaseSync(targetPath);
  const app = createApp(auth, source);
  const targetApp = createApp(auth, restored);
  try {
    const add = sourceDb.prepare(
      'INSERT INTO accounts (id, workspace_id, name, account_kind, currency) VALUES (?, ?, ?, ?, ?)',
    );
    add.run('jpy-asset', workspace, 'Synthetic yen balance', 'asset', 'JPY');
    add.run('jpy-equity', workspace, 'Synthetic yen equity', 'equity', 'JPY');
    await source.categories.list(workspace);
    const accounts = await source.ledger.listAccounts(workspace);
    const write = async (id, kind, date, postings, categoryId, reversalOfId) => {
      const journal = createJournalTransaction(
        {
          id,
          kind,
          workspaceId: workspace,
          actorId: actor,
          occurredAt: date,
          description: id === '02-groceries' ? '@synthetic purchase' : `Synthetic ${id}`,
          postings,
          ...(reversalOfId ? { reversalOfId } : {}),
        },
        accounts,
      );
      await source.ledger.createAtomically(
        {
          ...journal,
          postings: journal.postings.map((row) =>
            categoryId && row.accountId === food ? { ...row, categoryId } : row,
          ),
        },
        id,
        id,
      );
    };
    await write('01-opening', 'opening_balance', '2028-01-01T05:00:00Z', [
      posting(checking, 'debit', 1000000n),
      posting(card, 'credit', 10000n),
      posting(equity, 'credit', 990000n),
      posting('jpy-asset', 'debit', 100n, 'JPY'),
      posting('jpy-equity', 'credit', 100n, 'JPY'),
    ]);
    await write(
      '02-groceries',
      'expense',
      at,
      [posting(food, 'debit', 30000n), posting(checking, 'credit', 30000n)],
      groceries,
    );
    await write('03-transfer', 'transfer', at, [
      posting(savings, 'debit', 200000n),
      posting(checking, 'credit', 200000n),
    ]);
    await write(
      '04-refund',
      'refund',
      at,
      [posting(checking, 'debit', 3000n), posting(food, 'credit', 3000n)],
      groceries,
      '02-groceries',
    );
    await write('05-card-payment', 'card_settlement', at, [
      posting(card, 'debit', 10000n),
      posting(checking, 'credit', 10000n),
    ]);
    await source.budgets.createDraft(workspace, actor, 'year-budget', {
      periodType: 'annual',
      periodStart: yearStart,
      periodEnd: '2029-01-01',
      currency: 'CAD',
      lines: [{ categoryId: groceries, planned: money(500000n) }],
    });
    await source.budgets.activate(workspace, 'year-budget', 1, at);
    await source.goals.create(
      workspace,
      actor,
      {
        id: 'goal',
        title: 'Synthetic goal',
        goalType: 'simple',
        target: money(50000n),
        deadline: null,
        components: [],
      },
      at,
    );
    await source.goals.transition(workspace, actor, 'goal', 1, 'queued', 'Synthetic', at);
    await source.goals.transition(workspace, actor, 'goal', 2, 'active', 'Synthetic', at);
    await source.reservations.commit(workspace, actor, {
      groupId: 'reservation',
      accountId: checking,
      goalId: 'goal',
      action: 'reserve',
      amount: money(15000n),
      at,
    });

    const view = `/reports/net-worth?asOf=${yearEnd}`;
    const native = await json(app, view);
    expect(native.totals).toMatchObject([
      { currency: 'CAD', netWorthMinor: '963000', recognizedExpenseMinor: '27000' },
      { currency: 'JPY', netWorthMinor: '100', recognizedExpenseMinor: '0' },
    ]);
    const annual = await json(app, '/budgets/year-budget/variance?includeTransactions=true');
    expect(annual.lines).toEqual([
      {
        categoryId: groceries,
        plannedMinor: '500000',
        actualMinor: '27000',
        varianceMinor: '-473000',
        transactionIds: ['02-groceries', '04-refund'],
      },
    ]);
    const rate = (asOf, rateDecimal) => ({
      asOf,
      rateDecimal,
      baseCurrency: 'JPY',
      quoteCurrency: 'CAD',
      source: 'Synthetic year-end FX',
    });
    const compared = `${view}&reportingCurrency=CAD&compareAsOf=${yearStart}`;
    await json(app, '/fx-rates', rate(yearStart, '0.009'), 201);
    expect((await json(app, compared)).valuation).toMatchObject({
      totalMinor: null,
      missingCurrencies: ['JPY'],
    });
    await json(app, '/fx-rates', rate(yearEnd, '0.01'), 201);
    const converted = await json(app, compared);
    expect(converted.totals).toEqual(native.totals);
    expect(converted.valuation).toMatchObject({
      totalMinor: '963100',
      rows: [{ currency: 'CAD' }, { currency: 'JPY', rate: rate(yearEnd, '0.01') }],
      comparison: { netWorthMovementMinor: '-26990', fxMovementMinor: '10' },
      investmentReturnMinor: null,
    });
    // Zero recognized income minus CAD 270 consumption produces CAD -270 operating
    // savings. The CAD 0.10 translated FX movement accounts for the difference.
    expect(
      BigInt(converted.valuation.comparison.netWorthMovementMinor) -
        BigInt(converted.valuation.comparison.fxMovementMinor),
    ).toBe(-27000n);

    const backup = BackupV1Schema.parse(await json(app, '/exports/backup'));
    expect(backup.journals).toHaveLength(5);
    expect(backup.allocations).toHaveLength(1);
    const csv = await app.request(`${root}/exports/csv`);
    expect(await csv.text()).toContain('"\'@synthetic purchase"');

    targetDb.prepare('INSERT INTO users (id) VALUES (?)').run(actor);
    targetDb
      .prepare(
        'INSERT INTO workspaces (id, name, reporting_currency, timezone, created_by) VALUES (?, ?, ?, ?, ?)',
      )
      .run(workspace, 'Synthetic restored workspace', 'CAD', 'America/Toronto', actor);
    targetDb
      .prepare('INSERT INTO memberships (workspace_id, user_id, role) VALUES (?, ?, ?)')
      .run(workspace, actor, 'owner');
    const preflight = await json(targetApp, '/backups/validate', backup);
    expect(preflight).toMatchObject({
      cleanTarget: true,
      counts: { journals: 5, postings: 13, budgets: 1, goals: 1, allocations: 1 },
    });
    await json(targetApp, '/backups/validate', { ...backup, schemaVersion: 0 }, 400);
    await json(
      targetApp,
      '/backups/validate',
      { ...backup, allocations: [...backup.allocations, ...backup.allocations] },
      422,
    );
    restoreFixture(targetDb, backup);
    expect(() => restoreFixture(targetDb, backup)).toThrow(/occupied/);
    const reexport = await json(targetApp, '/exports/backup');
    expect(reexport).toEqual(backup);
    expect(await json(targetApp, '/backups/validate', reexport)).toMatchObject({
      cleanTarget: false,
      digest: preflight.digest,
    });
    expect(await json(targetApp, view)).toEqual(native);
    expect(await json(targetApp, '/budgets/year-budget/variance?includeTransactions=true')).toEqual(
      annual,
    );
    expect(targetDb.prepare('PRAGMA foreign_key_check').all()).toEqual([]);

    const importRequest = {
      csv: 'Date,Memo,Amount,Currency,Category,Ref\n2028-01-15,Synthetic valid,-5,CAD,groceries,a\n2028-01-15,Synthetic redaction marker,bad,CAD,groceries,b',
      mapping: { date: 0, description: 1, amount: 2, currency: 3, category: 4, reference: 5 },
      cashAccountId: checking,
      expenseAccountId: food,
      incomeAccountId: 'demo-salary-cad',
    };
    const logging = ['log', 'warn', 'error'].map((key) => vi.spyOn(console, key));
    try {
      const preview = await json(app, '/imports/csv/preview', importRequest);
      expect(preview).toMatchObject({ ready: false, proposedPostings: 0 });
      expect(JSON.stringify(preview)).not.toContain('Synthetic redaction marker');
      const rejected = await json(
        app,
        '/imports/csv/commit',
        {
          request: importRequest,
          previewHash: preview.previewHash,
        },
        422,
      );
      expect(JSON.stringify(rejected)).not.toContain('Synthetic redaction marker');
      expect(await json(app, '/exports/backup')).toEqual(backup);
      for (const spy of logging) expect(spy).not.toHaveBeenCalled();
    } finally {
      for (const spy of logging) spy.mockRestore();
    }
    const duplicateInput = {
      ...importRequest,
      csv: importRequest.csv.split('\n').slice(0, 2).join('\n'),
    };
    const valid = await json(targetApp, '/imports/csv/preview', duplicateInput);
    expect(
      await json(targetApp, '/imports/csv/commit', {
        request: duplicateInput,
        previewHash: valid.previewHash,
      }),
    ).toEqual({ committed: 1, duplicates: 0 });
    expect(
      await json(targetApp, '/imports/csv/commit', {
        request: duplicateInput,
        previewHash: valid.previewHash,
      }),
    ).toEqual({ committed: 0, duplicates: 1 });
  } finally {
    sourceDb.close();
    targetDb.close();
    source.close();
    restored.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
