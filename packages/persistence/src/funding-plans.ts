import { PRIORITY_WEIGHT_POLICY } from '@finpath/core';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { PersistenceDatabase } from './accounts.js';
import type { AcceptedFundingPlan, FundingPlanRepository } from './repository.js';
import { fundingSnapshotToken } from './reservations.js';
import { fundingPlanAcceptances as accepted, fundingPlanVersions as traces } from './schema.js';

export function createFundingPlanRepository(db: PersistenceDatabase): FundingPlanRepository {
  const read = (workspaceId: string) =>
    db
      .select({
        id: accepted.planId,
        revision: accepted.revision,
        proposalJson: accepted.proposalJson,
        algorithmId: traces.algorithmId,
        algorithmVersion: traces.algorithmVersion,
        inputsHash: traces.inputHash,
        acceptedAt: traces.acceptedAt,
        acceptedBy: traces.acceptedBy,
      })
      .from(accepted)
      .innerJoin(
        traces,
        and(eq(accepted.workspaceId, traces.workspaceId), eq(accepted.planId, traces.id)),
      )
      .$dynamic()
      .where(eq(accepted.workspaceId, workspaceId));

  function acceptedPlan(
    row: Awaited<ReturnType<ReturnType<typeof read>['get']>>,
  ): AcceptedFundingPlan | undefined {
    if (!row || row.acceptedAt === null || row.acceptedBy === null) return undefined;
    return {
      ...row,
      revision: Number(row.revision),
      acceptedAt: row.acceptedAt,
      acceptedBy: row.acceptedBy,
    };
  }

  return {
    async currentRevision(workspaceId) {
      const result = await db
        .select({ revision: sql<number>`COALESCE(MAX(${accepted.revision}), 0)` })
        .from(accepted)
        .where(eq(accepted.workspaceId, workspaceId))
        .get();
      return Number(result?.revision ?? 0);
    },
    async list(workspaceId) {
      const rows = await read(workspaceId).orderBy(desc(accepted.revision)).all();
      return rows.map(acceptedPlan).filter((row) => row !== undefined);
    },
    async read(workspaceId, id) {
      return acceptedPlan(
        await read(workspaceId)
          .where(and(eq(accepted.workspaceId, workspaceId), eq(accepted.planId, id)))
          .get(),
      );
    },
    async accept(plan) {
      const {
        workspaceId,
        id,
        algorithmId,
        algorithmVersion,
        inputsHash,
        acceptedAt,
        acceptedBy,
        revision,
        proposalJson,
        snapshotToken,
        currency,
        inputSnapshot,
      } = plan;
      const traceInsert = db.insert(traces).select(
        db
          .select({
            id: sql<string>`${id}`.as('id'),
            workspaceId: sql<string>`${workspaceId}`.as('workspaceId'),
            algorithmId: sql<string>`${algorithmId}`.as('algorithmId'),
            algorithmVersion: sql<string>`${algorithmVersion}`.as('algorithmVersion'),
            inputHash: sql<string>`${inputsHash}`.as('inputHash'),
            inputSnapshot: sql<string>`${inputSnapshot}`.as('inputSnapshot'),
            policy:
              sql<string>`${JSON.stringify({ rank: 'GOAL_PRIORITY_MCDA@1.0.0', weights: PRIORITY_WEIGHT_POLICY })}`.as(
                'policy',
              ),
            provenance:
              sql<string>`${JSON.stringify({ specification: 'ALLOCATION', evidence: ['PRODUCT_POLICY'] })}`.as(
                'provenance',
              ),
            createdAt: sql<string>`${acceptedAt}`.as('createdAt'),
            acceptedAt: sql<string>`${acceptedAt}`.as('acceptedAt'),
            acceptedBy: sql<string>`${acceptedBy}`.as('acceptedBy'),
          })
          .from(sql`(SELECT 1)`)
          .where(sql`
          (${fundingSnapshotToken(workspaceId, currency)}) = ${snapshotToken}
        `),
      );
      const acceptance = db
        .insert(accepted)
        .values({ workspaceId, planId: id, revision, proposalJson });
      await db.batch([traceInsert, acceptance]);
      return {
        id,
        revision,
        algorithmId,
        algorithmVersion,
        inputsHash,
        acceptedAt,
        acceptedBy,
        proposalJson,
      };
    },
  };
}
