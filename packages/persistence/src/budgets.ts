import {
  validateBudgetLines,
  validateBudgetPeriod,
  type BudgetDraft,
  type BudgetVersion,
  type BudgetLine,
} from '@finpath/core';
import { getBudgetVariance } from './budget-variance.js';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { PersistenceDatabase } from './accounts.js';
import type { BudgetRepository } from './repository.js';
import { budgetLines, budgetVersions, retirementTransitions } from './schema.js';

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
    async createDraft(workspaceId, createdBy, id, input: BudgetDraft, guard, retirement) {
      validateBudgetPeriod(input);
      validateBudgetLines(input.currency, input.lines);
      const { periodType, periodStart, periodEnd, currency, lines } = input;
      const version = sql<number>`(
        SELECT COALESCE(MAX(version), 0) + 1 FROM budget_versions
        WHERE workspace_id = ${workspaceId} AND currency = ${currency} AND period_type = ${periodType}
          AND period_start = ${periodStart} AND period_end = ${periodEnd}
      )`;
      const goalGuard =
        guard?.goal === undefined
          ? sql`1`
          : sql`EXISTS (
          SELECT 1 FROM goals WHERE workspace_id = ${workspaceId} AND id = ${guard.goal.id}
            AND version = ${guard.goal.version} AND state IN ('funded', 'completed')
        )`;
      const projectedId =
        guard === undefined
          ? id
          : sql<string>`
        CASE WHEN ${goalGuard} AND (
          SELECT current.id FROM budget_versions current
          WHERE current.workspace_id = ${workspaceId} AND current.currency = ${currency}
            AND current.period_type = ${periodType} AND current.period_start = ${periodStart}
            AND current.period_end = ${periodEnd} AND current.state = 'active'
        ) IS ${guard.baseBudgetId} AND (
          SELECT current.revision FROM budget_versions current
          WHERE current.workspace_id = ${workspaceId} AND current.id = ${guard.baseBudgetId}
        ) IS ${guard.baseBudgetRevision} THEN ${id} ELSE NULL END
      `;
      const insert = db.insert(budgetVersions).values({
        id: projectedId,
        workspaceId,
        createdBy,
        periodType,
        periodStart,
        periodEnd,
        currency,
        version,
      });
      const linesToInsert = lineInserts(workspaceId, id, lines);
      if (retirement) {
        const activate = db
          .update(budgetVersions)
          .set({
            state: 'active',
            effectiveAt: retirement.effectiveAt,
            revision: 2,
          })
          .where(scope(workspaceId, id));
        const record = db.insert(retirementTransitions).values({
          workspaceId,
          budgetId: id,
          snapshotJson: retirement.snapshotJson,
        });
        await db.batch([insert, ...linesToInsert, activate, record]);
      } else if (lines.length === 0) await insert.run();
      else await db.batch([insert, ...linesToInsert]);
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

    async activate(workspaceId, id, expectedRevision, effectiveAt, expectedActiveVersion) {
      if (
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(effectiveAt) ||
        new Date(effectiveAt).toISOString() !== effectiveAt
      ) {
        throw new RangeError('Budget activation requires a canonical UTC timestamp');
      }
      const expectedActive =
        expectedActiveVersion === undefined
          ? undefined
          : sql`
        COALESCE((
          SELECT active.version FROM budget_versions AS active
          WHERE active.workspace_id = ${budgetVersions.workspaceId}
            AND active.currency = ${budgetVersions.currency}
            AND active.period_type = ${budgetVersions.periodType}
            AND active.period_start = ${budgetVersions.periodStart}
            AND active.period_end = ${budgetVersions.periodEnd}
            AND active.state = 'active'
        ), 0) = ${expectedActiveVersion}
      `;
      const [updated] = await db
        .update(budgetVersions)
        .set({
          state: 'active',
          effectiveAt,
          revision: checkedRevision(expectedRevision),
        })
        .where(and(scope(workspaceId, id), expectedActive))
        .returning({ id: budgetVersions.id });
      if (!updated)
        throw new RangeError('Budget version not found or activation precondition failed');
    },

    listRetirementTransitions(workspaceId) {
      return db
        .select({
          budgetId: retirementTransitions.budgetId,
          snapshotJson: retirementTransitions.snapshotJson,
        })
        .from(retirementTransitions)
        .where(eq(retirementTransitions.workspaceId, workspaceId))
        .orderBy(asc(retirementTransitions.budgetId));
    },

    list(workspaceId) {
      return readVersions(workspaceId);
    },

    async getVariance(workspaceId, id, includeTransactions = false) {
      const budget = await repository.get(workspaceId, id);
      return budget ? getBudgetVariance(db, budget, includeTransactions) : null;
    },

    async get(workspaceId, id) {
      const [version] = await readVersions(workspaceId, id);
      return version ?? null;
    },
  };

  async function readVersions(workspaceId: string, id?: string): Promise<BudgetVersion[]> {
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
      .where(
        id === undefined ? eq(budgetVersions.workspaceId, workspaceId) : scope(workspaceId, id),
      )
      .orderBy(
        desc(budgetVersions.periodStart),
        desc(budgetVersions.version),
        asc(budgetVersions.id),
        asc(budgetLines.categoryId),
      );

    const versions = new Map<string, BudgetVersion & { lines: BudgetLine[] }>();
    for (const { budget, categoryId, plannedMinor } of rows) {
      let version = versions.get(budget.id);
      if (!version) {
        version = {
          ...budget,
          version: Number(budget.version),
          revision: Number(budget.revision),
          lines: [],
        };
        versions.set(budget.id, version);
      }
      if (categoryId !== null && plannedMinor !== null) {
        version.lines.push({
          categoryId,
          planned: { currency: budget.currency, amountMinor: BigInt(plannedMinor) },
        });
      }
    }
    return [...versions.values()];
  }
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
