import type { DatabaseSync } from 'node:sqlite';

export function backupAccess(database: DatabaseSync, workspaceId: string, actorId: string) {
  const row = database
    .prepare(
      `SELECT EXISTS(SELECT 1 FROM accounts WHERE workspace_id = owner.workspace_id)
       OR EXISTS(SELECT 1 FROM categories WHERE workspace_id = owner.workspace_id)
       OR EXISTS(SELECT 1 FROM goals WHERE workspace_id = owner.workspace_id)
       OR EXISTS(SELECT 1 FROM budget_versions WHERE workspace_id = owner.workspace_id) AS present
     FROM memberships AS owner
     WHERE owner.workspace_id = ? AND owner.user_id = ?
       AND owner.role = 'owner' AND owner.status = 'active'`,
    )
    .get(workspaceId, actorId);
  return row ? { cleanTarget: row.present === 0 } : null;
}

export function readLocalBackup(database: DatabaseSync, workspaceId: string, actorId: string) {
  function read(query: string) {
    return database.prepare(query).all(workspaceId);
  }

  database.exec('BEGIN');
  try {
    if (!backupAccess(database, workspaceId, actorId)) return null;
    const accounts = read(
      'SELECT id, name, account_kind AS kind, currency, liquidity_class AS liquidityClass, archived_at AS archivedAt, created_at AS createdAt FROM accounts WHERE workspace_id = ? ORDER BY id LIMIT 1001',
    );
    const categories = read(
      'SELECT id, parent_id AS parentId, flow_type AS flowType, slug, name, archived_at AS archivedAt FROM categories WHERE workspace_id = ? ORDER BY id LIMIT 1001',
    );
    const transactions = read(
      'SELECT id, actor_id AS actorId, kind, occurred_at AS occurredAt, status, description, reversal_of_id AS reversalOfId, created_at AS createdAt FROM journal_transactions WHERE workspace_id = ? ORDER BY id LIMIT 1001',
    );
    const postingRows = read(
      'SELECT id, transaction_id AS parent, account_id AS accountId, side, category_id AS categoryId, CAST(amount_minor AS TEXT) AS amountMinor, currency FROM postings WHERE workspace_id = ? ORDER BY id LIMIT 10001',
    );
    const budgetRows = read(
      'SELECT id, period_type AS periodType, period_start AS periodStart, period_end AS periodEnd, currency, version, revision, state, effective_at AS effectiveAt, created_by AS createdBy FROM budget_versions WHERE workspace_id = ? ORDER BY id LIMIT 1001',
    );
    const lineRows = read(
      'SELECT version_id AS parent, category_id AS categoryId, CAST(planned_minor AS TEXT) AS amountMinor FROM budget_lines WHERE workspace_id = ? ORDER BY category_id LIMIT 10001',
    );
    const goalRows = read(
      'SELECT id, title, goal_type AS type, currency, CAST(target_minor AS TEXT) AS targetMinor, deadline, state, version FROM goals WHERE workspace_id = ? ORDER BY id LIMIT 1001',
    );
    const componentRows = read(
      'SELECT goal_id AS parent, id, title, CAST(amount_minor AS TEXT) AS targetMinor FROM goal_components WHERE workspace_id = ? ORDER BY id LIMIT 10001',
    );
    const eventRows = read(
      'SELECT goal_id AS parent, version, actor_id AS actorId, prior_state AS priorState, new_state AS newState, rationale AS reason, at FROM goal_events WHERE workspace_id = ? ORDER BY version LIMIT 10001',
    );
    const allocations = read(
      'SELECT event_group_id AS groupId, ordinal, source_account_id AS accountId, goal_id AS goalId, actor_id AS actorId, action, CAST(amount_minor AS TEXT) AS amountMinor, currency, at FROM allocation_events WHERE workspace_id = ? ORDER BY event_group_id, ordinal LIMIT 1001',
    );
    if ([postingRows, lineRows, componentRows, eventRows].some((rows) => rows.length > 10000)) {
      throw new RangeError('Backup exceeds local export limits');
    }
    const postings = groupByParent(
      postingRows.map(({ parent, amountMinor, currency, categoryId, ...row }) => ({
        parent,
        id: row.id,
        accountId: row.accountId,
        side: row.side,
        ...(categoryId === null ? {} : { categoryId }),
        amount: { amountMinor, currency },
      })),
    );
    const lines = groupByParent(lineRows);
    const components = groupByParent(componentRows);
    const events = groupByParent(eventRows);
    return {
      schemaVersion: 1,
      workspaceId,
      accounts,
      categories,
      journals: transactions.map((transaction) => ({
        ...transaction,
        postings: postings.get(transaction.id) ?? [],
      })),
      budgets: budgetRows.map((budget) => ({
        ...budget,
        lines: (lines.get(budget.id) ?? []).map(({ categoryId, amountMinor }) => ({
          categoryId,
          planned: { amountMinor, currency: budget.currency },
        })),
      })),
      goals: goalRows.map((goal) => ({
        ...goal,
        components: components.get(goal.id) ?? [],
        events: events.get(goal.id) ?? [],
      })),
      allocations,
    };
  } finally {
    database.exec('ROLLBACK');
  }
}

function groupByParent<Row extends { parent?: unknown }>(rows: readonly Row[]) {
  const groups = new Map<unknown, Omit<Row, 'parent'>[]>();
  for (const { parent, ...row } of rows) {
    const group = groups.get(parent) ?? [];
    group.push(row);
    groups.set(parent, group);
  }
  return groups;
}
