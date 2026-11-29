import { and, eq, sql } from 'drizzle-orm';
import type { PersistenceDatabase } from './accounts.js';
import type { OnboardingProfileRepository } from './repository.js';
import { memberships, onboardingProfiles, workspaces } from './schema.js';

export function createOnboardingRepository(db: PersistenceDatabase): OnboardingProfileRepository {
  return {
    async read(workspaceId, actorId) {
      const [row] = await db
        .select({
          currency: workspaces.reportingCurrency,
          timezone: workspaces.timezone,
          progressJson: onboardingProfiles.progressJson,
          revision: onboardingProfiles.revision,
        })
        .from(workspaces)
        .innerJoin(
          memberships,
          and(
            eq(memberships.workspaceId, workspaces.id),
            eq(memberships.userId, actorId),
            eq(memberships.status, 'active'),
          ),
        )
        .leftJoin(
          onboardingProfiles,
          and(
            eq(onboardingProfiles.workspaceId, workspaces.id),
            eq(onboardingProfiles.actorId, actorId),
          ),
        )
        .where(eq(workspaces.id, workspaceId));
      return row
        ? {
            ...row,
            currency: row.currency as 'CAD' | 'CNY' | 'JPY',
            revision: Number(row.revision ?? 0),
          }
        : null;
    },
    async save(workspaceId, actorId, progressJson, expectedRevision) {
      const [row] = await db
        .insert(onboardingProfiles)
        .select(
          db
            .select({
              workspaceId: memberships.workspaceId,
              actorId: memberships.userId,
              progressJson: sql<string>`${progressJson}`.as('progress_json'),
              revision: sql<number>`1`.as('revision'),
            })
            .from(memberships)
            .where(
              and(
                eq(memberships.workspaceId, workspaceId),
                eq(memberships.userId, actorId),
                eq(memberships.status, 'active'),
                expectedRevision !== undefined && expectedRevision > 0
                  ? sql`EXISTS (SELECT 1 FROM onboarding_profiles
                WHERE workspace_id = ${workspaceId} AND actor_id = ${actorId})`
                  : undefined,
              ),
            ),
        )
        .onConflictDoUpdate({
          target: [onboardingProfiles.workspaceId, onboardingProfiles.actorId],
          set: { progressJson, revision: sql`${onboardingProfiles.revision} + 1` },
          ...(expectedRevision === undefined
            ? {}
            : { setWhere: eq(onboardingProfiles.revision, expectedRevision) }),
        })
        .returning({ revision: onboardingProfiles.revision });
      return row !== undefined;
    },
  };
}
