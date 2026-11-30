import {
  API_PREFIX,
  CarCostConfirmRequestSchema,
  CarCostConfirmationSchema,
  type CarCostPreviewRequest,
  CarCostPreviewRequestSchema,
  CarCostPreviewResponseSchema,
  CarPurchaseRequestSchema,
  CategoryListSchema,
} from '@finpath/contracts';
import { carCostBudgetLines, fromJsonMoney } from '@finpath/core';
import type {
  BudgetRepository,
  CategoryRepository,
  GoalRepository,
  ScenarioRepository,
} from '@finpath/persistence/repository';
import type { Hono } from 'hono';
import { hashInputs } from './audit-hash.ts';
import { getAuthContext } from './auth.ts';
import { ApiFailure, type ApiEnvironment } from './errors.ts';
import { hasDatabaseMessage, readJson } from './request.ts';

type Repositories = {
  readonly goals?: GoalRepository;
  readonly budgets?: BudgetRepository;
  readonly categories?: CategoryRepository;
  readonly scenarios?: ScenarioRepository;
};

function monthAt(time: Date, timezone: string) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
  });
  const parts = Object.fromEntries(
    formatter.formatToParts(time).map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}`;
}

function monthEnd(start: string): string {
  const next = new Date(`${start}T00:00:00.000Z`);
  next.setUTCMonth(next.getUTCMonth() + 1);
  return next.toISOString().slice(0, 10);
}

export function registerCarPurchaseRoutes(app: Hono<ApiEnvironment>, repositories: Repositories) {
  const route = `${API_PREFIX}/private/goals/:id`;
  app.post(`${route}/car-purchase`, async (context) => {
    const { workspaceId, actorId } = getAuthContext(context);
    const { goals } = repositories;
    if (!goals) throw new ApiFailure('SERVICE_UNAVAILABLE');
    const body = CarPurchaseRequestSchema.safeParse(await readJson(context.req.raw));
    if (!body.success) throw new ApiFailure('INVALID_REQUEST');
    const id = context.req.param('id');
    const goal = await goals.get(workspaceId, id);
    if (!goal) throw new ApiFailure('NOT_FOUND');
    if (goal.version !== body.data.expectedVersion) throw new ApiFailure('CONFLICT');
    try {
      await goals.completeCarPurchase(
        workspaceId,
        actorId,
        id,
        goal.version,
        new Date().toISOString(),
      );
    } catch (error) {
      if (hasDatabaseMessage(error, 'invalid goal actor'))
        throw new ApiFailure('UNPROCESSABLE_ENTITY');
      if (error instanceof RangeError && error.message.includes('underfunded'))
        throw new ApiFailure('UNPROCESSABLE_ENTITY');
      if (
        error instanceof RangeError ||
        hasDatabaseMessage(error, 'invalid goal state or version') ||
        hasDatabaseMessage(error, 'NOT NULL constraint failed: goal_events.goal_id')
      )
        throw new ApiFailure('CONFLICT');
      throw error;
    }
    return context.json({ state: 'completed' });
  });

  async function prepare(workspaceId: string, id: string, input: CarCostPreviewRequest) {
    const { goals, budgets, categories, scenarios } = repositories;
    if (!goals || !budgets || !categories || !scenarios)
      throw new ApiFailure('SERVICE_UNAVAILABLE');
    const [goal, settings] = await Promise.all([
      goals.get(workspaceId, id),
      scenarios.settings(workspaceId),
    ]);
    if (!goal || !settings) throw new ApiFailure('NOT_FOUND');
    if (goal.state !== 'funded' && goal.state !== 'completed')
      throw new ApiFailure('UNPROCESSABLE_ENTITY');
    const { periodStart } = input;
    if (
      !periodStart.endsWith('-01') ||
      periodStart.slice(0, 7) <= monthAt(new Date(), settings.timezone)
    ) {
      throw new ApiFailure('UNPROCESSABLE_ENTITY');
    }
    const periodEnd = monthEnd(periodStart);
    const currency = goal.target.currency;
    const [versions, knownCategories] = await Promise.all([
      budgets.list(workspaceId),
      categories.list(workspaceId, false),
    ]);
    const allowed = new Set(
      knownCategories
        .filter(({ flowType, archivedAt }) => flowType === 'expense' && archivedAt === null)
        .map(({ id }) => id),
    );
    if (input.costs.some(({ categoryId }) => !allowed.has(categoryId)))
      throw new ApiFailure('UNPROCESSABLE_ENTITY');
    const active = versions.find(
      (version) =>
        version.state === 'active' &&
        version.currency === currency &&
        version.periodType === 'monthly' &&
        version.periodStart === periodStart,
    );
    if (active?.lines.some(({ categoryId }) => !allowed.has(categoryId))) {
      throw new ApiFailure('UNPROCESSABLE_ENTITY');
    }
    const costs = [...input.costs].sort((left, right) => (left.kind < right.kind ? -1 : 1));
    try {
      const lines = carCostBudgetLines(
        currency,
        active?.lines ?? [],
        costs.map(({ categoryId, amountMinor }) => ({
          categoryId,
          amountMinor: fromJsonMoney({ currency, amountMinor }).amountMinor,
        })),
      );
      const draft = { periodType: 'monthly' as const, periodStart, periodEnd, currency, lines };
      const guard = {
        goal: { id, version: goal.version },
        baseBudgetId: active?.id ?? null,
        baseBudgetRevision: active?.revision ?? null,
      };
      const previewHash = await hashInputs({
        workspaceId,
        draft,
        costs,
        guard: {
          goalId: id,
          goalVersion: goal.version,
          baseBudgetId: guard.baseBudgetId,
          baseBudgetRevision: guard.baseBudgetRevision,
        },
      });
      return { draft, guard, previewHash };
    } catch (error) {
      if (error instanceof RangeError || error instanceof TypeError)
        throw new ApiFailure('UNPROCESSABLE_ENTITY');
      throw error;
    }
  }

  app.get(`${route}/car-costs/categories`, async (context) => {
    const { workspaceId } = getAuthContext(context);
    const { categories, goals } = repositories;
    if (!categories || !goals) throw new ApiFailure('SERVICE_UNAVAILABLE');
    if (!(await goals.get(workspaceId, context.req.param('id')))) throw new ApiFailure('NOT_FOUND');
    const list = (await categories.list(workspaceId, false))
      .filter(({ flowType, archivedAt }) => flowType === 'expense' && archivedAt === null)
      .map(({ id, parentId, flowType, slug, name, archivedAt }) => ({
        id,
        parentId,
        flowType,
        slug,
        name,
        archivedAt,
      }));
    return context.json(CategoryListSchema.parse(list));
  });

  app.post(`${route}/car-costs/preview`, async (context) => {
    const { workspaceId } = getAuthContext(context);
    const body = CarCostPreviewRequestSchema.safeParse(await readJson(context.req.raw));
    if (!body.success) throw new ApiFailure('INVALID_REQUEST');
    const { draft, previewHash } = await prepare(workspaceId, context.req.param('id'), body.data);
    return context.json(
      CarCostPreviewResponseSchema.parse({
        periodStart: draft.periodStart,
        periodEnd: draft.periodEnd,
        currency: draft.currency,
        previewHash,
        lines: draft.lines.map(({ categoryId, planned }) => ({
          categoryId,
          plannedMinor: planned.amountMinor.toString(),
        })),
      }),
    );
  });

  app.post(`${route}/car-costs/confirm`, async (context) => {
    const { workspaceId, actorId } = getAuthContext(context);
    const { budgets } = repositories;
    if (!budgets) throw new ApiFailure('SERVICE_UNAVAILABLE');
    const body = CarCostConfirmRequestSchema.safeParse(await readJson(context.req.raw));
    if (!body.success) throw new ApiFailure('INVALID_REQUEST');
    const goalId = context.req.param('id');
    const { request, previewHash } = body.data;
    const budgetId = `car-costs-${await hashInputs({ goalId, previewHash, request: { ...request, costs: [...request.costs].sort((left, right) => (left.kind < right.kind ? -1 : 1)) } })}`;
    if (await budgets.get(workspaceId, budgetId))
      return context.json(CarCostConfirmationSchema.parse({ budgetId }));
    const prepared = await prepare(workspaceId, goalId, request);
    if (prepared.previewHash !== previewHash) throw new ApiFailure('CONFLICT');
    try {
      await budgets.createDraft(workspaceId, actorId, budgetId, prepared.draft, prepared.guard);
    } catch (error) {
      if (!(await budgets.get(workspaceId, budgetId))) {
        if (
          hasDatabaseMessage(error, 'NOT NULL constraint failed: budget_versions.id') ||
          hasDatabaseMessage(error, 'FOREIGN KEY constraint failed') ||
          hasDatabaseMessage(error, 'budget lines require a draft and an active expense category')
        )
          throw new ApiFailure('CONFLICT');
        if (hasDatabaseMessage(error, 'invalid budget actor'))
          throw new ApiFailure('UNPROCESSABLE_ENTITY');
        throw error;
      }
    }
    return context.json(CarCostConfirmationSchema.parse({ budgetId }));
  });
}
