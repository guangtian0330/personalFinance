import { calculateBudgetVariance, type BudgetVersion, type ExpenseMovement } from '@finpath/core';
import { and, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import type { PersistenceDatabase } from './accounts.js';
import { accounts, categories, journalTransactions, postings, workspaces } from './schema.js';

export async function getBudgetVariance(
  db: PersistenceDatabase,
  budget: BudgetVersion,
  includeTransactions: boolean,
) {
  const { workspaceId, currency, periodStart, periodEnd } = budget;
  const [[workspace], categoryRows, movementRows] = await Promise.all([
    db
      .select({ timezone: workspaces.timezone })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId)),
    db
      .select({ id: categories.id, parentId: categories.parentId })
      .from(categories)
      .where(eq(categories.workspaceId, workspaceId)),
    db
      .select({
        transactionId: journalTransactions.id,
        occurredAt: journalTransactions.occurredAt,
        side: postings.side,
        amountMinor: sql<string>`CAST(${postings.amountMinor} AS TEXT)`,
        categoryId: sql<string | null>`COALESCE(${postings.categoryId}, (
        WITH RECURSIVE linked(id, kind, target_id, side, category_id) AS (
          SELECT ${journalTransactions.id}, ${journalTransactions.kind},
            ${journalTransactions.reversalOfId}, ${postings.side}, ${postings.categoryId}
          UNION
          SELECT target.id, target.kind, target.reversal_of_id, original.side, original.category_id
          FROM linked
          JOIN journal_transactions AS target
            ON target.workspace_id = ${postings.workspaceId} AND target.id = linked.target_id
            AND target.status IN ('posted', 'reversed')
          JOIN postings AS original
            ON original.workspace_id = target.workspace_id AND original.transaction_id = target.id
            AND original.account_id = ${postings.accountId}
            AND original.currency = ${postings.currency} AND original.side <> linked.side
          WHERE linked.category_id IS NULL AND linked.kind IN ('refund', 'reversal')
        )
        SELECT MIN(category_id) FROM linked
        HAVING COUNT(DISTINCT category_id) = 1
          AND COUNT(*) FILTER (WHERE category_id IS NULL AND kind NOT IN ('refund', 'reversal')) = 0
      ))`,
      })
      .from(journalTransactions)
      .innerJoin(
        postings,
        and(
          eq(postings.workspaceId, journalTransactions.workspaceId),
          eq(postings.transactionId, journalTransactions.id),
        ),
      )
      .innerJoin(
        accounts,
        and(eq(accounts.workspaceId, postings.workspaceId), eq(accounts.id, postings.accountId)),
      )
      .where(
        and(
          eq(journalTransactions.workspaceId, workspaceId),
          eq(postings.currency, currency),
          eq(accounts.accountKind, 'expense'),
          inArray(journalTransactions.status, ['posted', 'reversed']),
          inArray(journalTransactions.kind, ['expense', 'refund', 'reversal', 'loan_payment']),
          // Fetch a padded UTC window using the journal index; exact inclusion is by local date.
          gte(journalTransactions.occurredAt, paddedDate(periodStart, -1)),
          lt(journalTransactions.occurredAt, paddedDate(periodEnd, 1)),
        ),
      ),
  ]);
  if (!workspace) throw new RangeError('Budget workspace not found');
  const movements: ExpenseMovement[] = movementRows.flatMap((row) =>
    row.categoryId === null
      ? []
      : [
          {
            transactionId: row.transactionId,
            occurredAt: row.occurredAt,
            side: row.side as ExpenseMovement['side'],
            categoryId: row.categoryId,
            amountMinor: BigInt(row.amountMinor),
          },
        ],
  );
  const parents = new Map(categoryRows.map((node) => [node.id, node.parentId]));
  return calculateBudgetVariance(
    budget,
    movements,
    parents,
    workspace.timezone,
    includeTransactions,
  );
}

function paddedDate(date: string, days: number): string {
  const padded = new Date(`${date}T00:00:00.000Z`);
  padded.setUTCDate(padded.getUTCDate() + days);
  return padded.getUTCFullYear() < 0 ? '0000-01-01' : padded.toISOString().slice(0, 10);
}
