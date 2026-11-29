import { and, desc, eq } from 'drizzle-orm';
import type { PersistenceDatabase } from './accounts.js';
import type { ScenarioRepository } from './repository.js';
import { scenarios, workspaces } from './schema.js';

export function createScenarioRepository(db: PersistenceDatabase): ScenarioRepository {
  return {
    async settings(workspaceId) {
      return db
        .select({ timezone: workspaces.timezone, currency: workspaces.reportingCurrency })
        .from(workspaces)
        .where(eq(workspaces.id, workspaceId))
        .get();
    },
    async list(workspaceId) {
      const rows = await db
        .select({ snapshot: scenarios.snapshotJson })
        .from(scenarios)
        .where(eq(scenarios.workspaceId, workspaceId))
        .orderBy(desc(scenarios.createdAt), scenarios.id);
      return rows.map(({ snapshot }) => snapshot);
    },
    async save({ baselineHash, ...input }) {
      await db
        .insert(scenarios)
        .values({ ...input, baselineSnapshotId: baselineHash })
        .onConflictDoNothing({ target: [scenarios.workspaceId, scenarios.id] });
      const row = await db
        .select({ snapshot: scenarios.snapshotJson })
        .from(scenarios)
        .where(and(eq(scenarios.workspaceId, input.workspaceId), eq(scenarios.id, input.id)))
        .get();
      if (!row) throw new Error('Detached scenario was not saved');
      return row.snapshot;
    },
  };
}
