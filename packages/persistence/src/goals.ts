import { createReservationRepository, fundingSnapshotToken } from './reservations.js';
import { canTransitionGoal, validateGoalDraft, type Goal, type GoalState } from '@finpath/core';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { PersistenceDatabase } from './accounts.js';
import type { GoalRepository } from './repository.js';
import { goalComponents, goalEvents, goals } from './schema.js';

export function createGoalRepository(db: PersistenceDatabase): GoalRepository {
  const scope = (workspaceId: string, id: string) =>
    and(eq(goals.workspaceId, workspaceId), eq(goals.id, id));

  const repository: GoalRepository = {
    async create(workspaceId, actorId, draft, at) {
      validateGoalDraft(draft);
      validateEvent('Goal created', at);
      const { id, title, goalType, deadline, target, components } = draft;
      const goal = db.insert(goals).values({
        workspaceId,
        id,
        title,
        goalType,
        deadline,
        currency: target.currency,
        targetMinor: target.amountMinor,
      });
      const event = db.insert(goalEvents).values({
        workspaceId,
        goalId: id,
        version: 1,
        actorId,
        newState: 'draft',
        reason: 'Goal created',
        at,
      });
      const inserts = [];
      // Each row binds five values. Stay within the D1 statement limit.
      for (let offset = 0; offset < components.length; offset += 20) {
        inserts.push(
          db.insert(goalComponents).values(
            components.slice(offset, offset + 20).map((component) => ({
              workspaceId,
              goalId: id,
              id: component.id,
              title: component.title,
              amountMinor: component.target.amountMinor,
            })),
          ),
        );
      }
      await db.batch([goal, ...inserts, event]);
    },
    async get(workspaceId, id) {
      const [goal] = await readGoals(workspaceId, id);
      return goal ?? null;
    },
    list(workspaceId) {
      return readGoals(workspaceId);
    },
    async transition(workspaceId, actorId, id, expectedVersion, to, reason, at) {
      validateEvent(reason, at);
      if (
        !Number.isSafeInteger(expectedVersion) ||
        expectedVersion < 1 ||
        expectedVersion === Number.MAX_SAFE_INTEGER
      ) {
        throw new RangeError('Invalid goal version');
      }
      const [goal] = await db
        .select({ state: goals.state, version: goals.version })
        .from(goals)
        .where(scope(workspaceId, id));
      if (
        !goal ||
        Number(goal.version) !== expectedVersion ||
        !canTransitionGoal(goal.state as GoalState, to)
      )
        throw new RangeError('Invalid goal state or version');
      // The trigger compares the same prior version and atomically projects the accepted event.
      await db
        .insert(goalEvents)
        .values({
          workspaceId,
          goalId: id,
          actorId,
          version: expectedVersion + 1,
          priorState: goal.state,
          newState: to,
          reason,
          at,
        })
        .run();
    },
    async completeCarPurchase(workspaceId, actorId, id, expectedVersion, at) {
      const goal = await repository.get(workspaceId, id);
      if (
        !goal ||
        goal.version !== expectedVersion ||
        expectedVersion > Number.MAX_SAFE_INTEGER - 3
      )
        throw new RangeError('Invalid goal state or version');
      if (goal.state === 'completed') return;

      const requiresFunding = goal.state === 'active' || goal.state === 'paused';
      const snapshot = requiresFunding
        ? await createReservationRepository(db).fundingPlanSnapshot(
            workspaceId,
            goal.target.currency,
          )
        : null;
      if (snapshot && (snapshot.reservedByGoal.get(id) ?? 0n) < goal.target.amountMinor)
        throw new RangeError('Purchase goal is underfunded');
      const transitions = requiresFunding
        ? (['funded', 'executing', 'completed'] as const)
        : goal.state === 'funded'
          ? (['executing', 'completed'] as const)
          : goal.state === 'executing'
            ? (['completed'] as const)
            : [];
      if (transitions.length === 0) throw new RangeError('Invalid goal state or version');

      const statements = transitions.map((newState, index) =>
        db.insert(goalEvents).values({
          workspaceId,
          goalId:
            snapshot && index === 0
              ? sql<string>`
          CASE WHEN (${fundingSnapshotToken(workspaceId, goal.target.currency)}) = ${snapshot.token}
            THEN ${id} ELSE NULL END`
              : id,
          actorId,
          version: expectedVersion + index + 1,
          priorState: index === 0 ? goal.state : (transitions[index - 1] ?? goal.state),
          newState,
          reason: 'User recorded completed car purchase',
          at,
        }),
      );
      const [first, ...remaining] = statements;
      if (!first) throw new Error('Missing completion events');
      await db.batch([first, ...remaining]);
    },

    async history(workspaceId, id) {
      const events = await db
        .select()
        .from(goalEvents)
        .where(and(eq(goalEvents.workspaceId, workspaceId), eq(goalEvents.goalId, id)))
        .orderBy(asc(goalEvents.version));
      return events.map(({ actorId, priorState, newState, version, reason, at }) => ({
        actorId,
        priorState: priorState as GoalState | null,
        newState: newState as GoalState,
        version: Number(version),
        reason,
        at,
      }));
    },
  };

  return repository;

  async function readGoals(workspaceId: string, id?: string): Promise<Goal[]> {
    const rows = await db
      .select({
        id: goals.id,
        workspaceId: goals.workspaceId,
        title: goals.title,
        goalType: goals.goalType,
        currency: goals.currency,
        deadline: goals.deadline,
        state: goals.state,
        version: goals.version,
        targetMinor: sql<string>`CAST(${goals.targetMinor} AS TEXT)`.as('target_minor_text'),
        componentId: sql<string | null>`${goalComponents.id}`.as('component_id'),
        componentTitle: sql<string | null>`${goalComponents.title}`.as('component_title'),
        componentMinor: sql<string | null>`CAST(${goalComponents.amountMinor} AS TEXT)`.as(
          'component_minor',
        ),
      })
      .from(goals)
      .leftJoin(
        goalComponents,
        and(eq(goalComponents.workspaceId, goals.workspaceId), eq(goalComponents.goalId, goals.id)),
      )
      .where(id === undefined ? eq(goals.workspaceId, workspaceId) : scope(workspaceId, id))
      .orderBy(asc(goals.id), asc(goalComponents.id));

    const aggregates = new Map<string, Goal & { components: Goal['components'][number][] }>();
    for (const row of rows) {
      const { id, title, goalType, currency, deadline, state, version, targetMinor } = row;
      let aggregate = aggregates.get(id);
      if (!aggregate) {
        aggregate = {
          id,
          workspaceId,
          title,
          goalType,
          deadline,
          state: state as GoalState,
          version: Number(version),
          target: { currency, amountMinor: BigInt(targetMinor) },
          components: [],
        };
        aggregates.set(id, aggregate);
      }
      if (row.componentId !== null && row.componentTitle !== null && row.componentMinor !== null) {
        aggregate.components.push({
          id: row.componentId,
          title: row.componentTitle,
          target: { currency, amountMinor: BigInt(row.componentMinor) },
        });
      }
    }
    return [...aggregates.values()];
  }
}

function validateEvent(reason: string, at: string) {
  if (
    !reason.trim() ||
    reason.trim().length > 200 ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(at) ||
    new Date(at).toISOString() !== at
  ) {
    throw new RangeError('Goal events require a reason and canonical UTC timestamp');
  }
}
