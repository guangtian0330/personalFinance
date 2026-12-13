import { allocationRoutes, type AllocationGuard } from './allocations.ts';
import {
  API_PREFIX,
  CreateGoalRequestSchema,
  GoalListSchema,
  GoalFundingPreviewRequestSchema,
  GoalFundingPreviewResponseSchema,
  type GoalFundingPreview,
  GoalResponseSchema,
  TransitionGoalRequestSchema,
} from '@finpath/contracts';
import { canTransitionGoal, fromJsonMoney, type Goal } from '@finpath/core';
import type {
  GoalRepository,
  LedgerRepository,
  ReservationRepository,
} from '@finpath/persistence/repository';
import type { Hono } from 'hono';
import { getAuthContext } from './auth.ts';
import { ApiFailure, type ApiEnvironment } from './errors.ts';
import { hasDatabaseMessage, readJson } from './request.ts';

export function registerGoalRoutes(
  app: Hono<ApiEnvironment>,
  repository: GoalRepository | undefined,
  ledger?: LedgerRepository,
  reservations?: ReservationRepository,
  guard?: AllocationGuard,
) {
  const allocations = allocationRoutes(app, repository, ledger, reservations, guard);
  const path = `${API_PREFIX}/private/goals`;
  app.get(path, async (context) => {
    const { workspaceId } = getAuthContext(context);
    if (!repository) throw new ApiFailure('SERVICE_UNAVAILABLE');
    return context.json(GoalListSchema.parse((await repository.list(workspaceId)).map(toResponse)));
  });
  app.post(path, async (context) => {
    const { workspaceId, actorId } = getAuthContext(context);
    if (!repository) throw new ApiFailure('SERVICE_UNAVAILABLE');
    const body = CreateGoalRequestSchema.safeParse(await readJson(context.req.raw));
    if (!body.success) throw new ApiFailure('INVALID_REQUEST');
    const { currency, title, type, targetMinor, deadline, components } = body.data;
    const id = crypto.randomUUID();
    try {
      await repository.create(
        workspaceId,
        actorId,
        {
          id,
          title,
          goalType: type,
          deadline,
          target: fromJsonMoney({ currency, amountMinor: targetMinor }),
          components: (components ?? []).map((item) => ({
            id: crypto.randomUUID(),
            title: item.title,
            target: fromJsonMoney({ currency, amountMinor: item.targetMinor }),
          })),
        },
        new Date().toISOString(),
      );
    } catch (error) {
      if (
        error instanceof RangeError ||
        error instanceof TypeError ||
        hasDatabaseMessage(error, 'invalid goal actor')
      )
        throw new ApiFailure('UNPROCESSABLE_ENTITY');
      throw error;
    }
    const goal = await repository.get(workspaceId, id);
    if (!goal) throw new ApiFailure('INTERNAL_ERROR');
    return context.json(toResponse(goal), 201);
  });
  app.post(`${path}/:id/transition`, async (context) => {
    const { workspaceId, actorId } = getAuthContext(context);
    if (!repository) throw new ApiFailure('SERVICE_UNAVAILABLE');
    const body = TransitionGoalRequestSchema.safeParse(await readJson(context.req.raw));
    if (!body.success) throw new ApiFailure('INVALID_REQUEST');
    const id = context.req.param('id');
    const { expectedVersion, to, reason } = body.data;
    const current = await repository.get(workspaceId, id);
    if (!current) throw new ApiFailure('NOT_FOUND');
    if (current.version !== expectedVersion) throw new ApiFailure('CONFLICT');
    // Funded is requested by the funding workflow once it verifies coverage.
    if (to === 'funded' || !canTransitionGoal(current.state, to)) {
      throw new ApiFailure('UNPROCESSABLE_ENTITY');
    }
    try {
      await repository.transition(
        workspaceId,
        actorId,
        id,
        expectedVersion,
        to,
        reason,
        new Date().toISOString(),
      );
    } catch (error) {
      if (hasDatabaseMessage(error, 'GOAL_ACTIVE_LIMIT')) throw new ApiFailure('GOAL_ACTIVE_LIMIT');
      if (
        error instanceof RangeError ||
        hasDatabaseMessage(error, 'invalid goal state or version') ||
        hasDatabaseMessage(error, 'existing goal event cannot be replaced')
      )
        throw new ApiFailure('CONFLICT');
      if (hasDatabaseMessage(error, 'invalid goal actor'))
        throw new ApiFailure('UNPROCESSABLE_ENTITY');
      throw error;
    }
    return context.json(toResponse({ ...current, state: to, version: expectedVersion + 1 }));
  });
  app.post(`${API_PREFIX}/private/goal-allocations/preview`, async (context) => {
    const { workspaceId } = getAuthContext(context);
    if (!repository || !ledger || !reservations) throw new ApiFailure('SERVICE_UNAVAILABLE');
    const input = await readJson(context.req.raw);
    if (input && typeof input === 'object' && 'confirmable' in input)
      return allocations(context, input);
    const body = GoalFundingPreviewRequestSchema.safeParse(input);
    if (!body.success) throw new ApiFailure('INVALID_REQUEST');
    const { goalId, sourceAccountId, amountMinor } = body.data;
    const [goal, accounts] = await Promise.all([
      repository.get(workspaceId, goalId),
      ledger.listAccounts(workspaceId),
    ]);
    const account = accounts.find((candidate) => candidate.id === sourceAccountId);
    if (!goal || !account) throw new ApiFailure('NOT_FOUND');
    const reasons: GoalFundingPreview['reasons'] = [];
    if (account.kind !== 'asset' || account.liquidityClass !== 'liquid')
      reasons.push('ACCOUNT_INELIGIBLE');
    if (account.currency !== goal.target.currency) reasons.push('CURRENCY_MISMATCH');
    if (goal.state !== 'active') reasons.push('GOAL_NOT_ACTIVE');
    try {
      fromJsonMoney({ currency: goal.target.currency, amountMinor });
    } catch {
      throw new ApiFailure('UNPROCESSABLE_ENTITY');
    }
    if (
      reasons.length === 0 &&
      BigInt(amountMinor) > (await reservations.available(workspaceId, sourceAccountId))
    ) {
      reasons.push('INSUFFICIENT_FUNDS');
    }
    return context.json(
      GoalFundingPreviewResponseSchema.parse({ feasible: reasons.length === 0, reasons }),
    );
  });
}

function toResponse(goal: Goal) {
  return GoalResponseSchema.parse({
    id: goal.id,
    title: goal.title,
    type: goal.goalType,
    currency: goal.target.currency,
    targetMinor: goal.target.amountMinor.toString(),
    deadline: goal.deadline,
    state: goal.state,
    version: goal.version,
    components: goal.components.map((item) => ({
      id: item.id,
      title: item.title,
      targetMinor: item.target.amountMinor.toString(),
    })),
  });
}
