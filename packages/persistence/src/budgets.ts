import {
  validateBudgetLines,
  validateBudgetPeriod,
  type BudgetDraft,
  type BudgetLine,
} from '@finpath/core';
import { getBudgetVariance } from './budget-variance.js';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { PersistenceDatabase } from './accounts.js';
import type { BudgetRepository } from './repository.js';
import { budgetLines, budgetVersions } from './schema.js';

export function createBudgetRepository(db: PersistenceDatabase): BudgetRepository {
  const scope = (workspaceId: string, id: string) =>
    and(eq(budgetVersions.workspaceId, workspaceId), eq(budgetVersions.id, id));
  const lineScope = (workspaceId: string, id: string) =>
    and(eq(budgetLines.workspaceId, workspaceId), eq(budgetLines.versionId, id));
  function lineInserts(workspaceId: string, id: string, lines: readonly BudgetLine[]) {
    // D1 permits 100 bind parameters per statement, with four per line here.
    const maxLinesPerInsert = 25;
    const statements = [];
    for (let offset = 0; offset < lines.length; offset += maxLinesPerInsert) {
      statements.push(
        db.insert(budgetLines).values(
          lines.slice(offset, offset + maxLinesPerInsert).map((line) => ({
            workspaceId,
            versionId: id,
            categoryId: line.categoryId,
            plannedMinor: line.planned.amountMinor,
          })),
        ),
      );
    }
    return statements;
  }

  const repository: BudgetRepository = {
    async createDraft(workspaceId, createdBy, id, input: BudgetDraft) {
      validateBudgetPeriod(input);
      validateBudgetLines(input.currency, input.lines);
      const { periodType, periodStart, periodEnd, currency, lines } = input;
      const version = sql<number>`(
        SELECT COALESCE(MAX(version), 0) + 1 FROM budget_versions
        WHERE workspace_id = ${workspaceId} AND currency = ${currency} AND period_type = ${periodType}
          AND period_start = ${periodStart} AND period_end = ${periodEnd}
      )`;
      const insert = db.insert(budgetVersions).values({
        id,
        workspaceId,
        createdBy,
        periodType,
        periodStart,
        periodEnd,
        currency,
        version,
      });
      if (lines.length === 0) await insert.run();
      else await db.batch([insert, ...lineInserts(workspaceId, id, lines)]);
    },

    async replaceDraftLines(workspaceId, id, expectedRevision, lines) {
      const [draft] = await db
        .select({ currency: budgetVersions.currency })
        .from(budgetVersions)
        .where(scope(workspaceId, id));
      if (!draft) throw new RangeError('Budget version not found');
      validateBudgetLines(draft.currency, lines);
      const update = db
        .update(budgetVersions)
        .set({
          revision: checkedRevision(expectedRevision),
        })
        .where(scope(workspaceId, id));
      const remove = db.delete(budgetLines).where(lineScope(workspaceId, id));
      await db.batch([update, remove, ...lineInserts(workspaceId, id, lines)]);
    },

    async activate(workspaceId, id, expectedRevision, effectiveAt) {
      if (
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(effectiveAt) ||
        new Date(effectiveAt).toISOString() !== effectiveAt
      ) {
        throw new RangeError('Budget activation requires a canonical UTC timestamp');
      }
      const [updated] = await db
        .update(budgetVersions)
        .set({
          state: 'active',
          effectiveAt,
          revision: checkedRevision(expectedRevision),
        })
        .where(scope(workspaceId, id))
        .returning({ id: budgetVersions.id });
      if (!updated) throw new RangeError('Budget version not found');
    },

    async getVariance(workspaceId, id) {
      const budget = await repository.get(workspaceId, id);
      return budget ? getBudgetVariance(db, budget) : null;
    },

    async get(workspaceId, id) {
      const rows = await db
        .select({
          budget: budgetVersions,
          categoryId: budgetLines.categoryId,
          plannedMinor: sql<string | null>`CAST(${budgetLines.plannedMinor} AS TEXT)`,
        })
        .from(budgetVersions)
        .leftJoin(
          budgetLines,
          and(
            eq(budgetLines.workspaceId, budgetVersions.workspaceId),
            eq(budgetLines.versionId, budgetVersions.id),
          ),
        )
        .where(scope(workspaceId, id))
        .orderBy(asc(budgetLines.categoryId));
      const [first] = rows;
      if (!first) return null;
      const currency = first.budget.currency;
      return {
        ...first.budget,
        version: Number(first.budget.version),
        revision: Number(first.budget.revision),
        lines: rows.flatMap(({ categoryId, plannedMinor }) =>
          categoryId === null || plannedMinor === null
            ? []
            : [{ categoryId, planned: { currency, amountMinor: BigInt(plannedMinor) } }],
        ),
      };
    },
  };
  return repository;
}

// The transition trigger aborts the entire write on a stale revision.
function checkedRevision(expectedRevision: number) {
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 1) {
    throw new RangeError('Expected revision must be a positive safe integer');
  }
  return sql<number>`CASE WHEN ${budgetVersions.revision} = ${expectedRevision}
    THEN ${budgetVersions.revision} + 1 ELSE 0 END`;
}
