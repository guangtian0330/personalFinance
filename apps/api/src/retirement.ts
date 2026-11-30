import {
  API_PREFIX,
  RetirementOptionsSchema,
  RetirementConfirmationSchema,
  RetirementConfirmRequestSchema,
  RetirementHistorySchema,
  type RetirementPreviewRequest,
  RetirementPreviewRequestSchema,
  RetirementPreviewResponseSchema,
} from '@finpath/contracts';
import {
  type BudgetDraft,
  type CurrencyCode,
  fromJsonMoney,
  retirementBudgetLines,
  retirementStageAt,
} from '@finpath/core';
import type {
  BudgetRepository,
  CategoryRepository,
  ScenarioRepository,
} from '@finpath/persistence/repository';
import type { Hono } from 'hono';
import { canonicalJson, hashInputs } from './audit-hash.ts';
import { getAuthContext } from './auth.ts';
import { ApiFailure, type ApiEnvironment } from './errors.ts';
import { hasDatabaseMessage, readJson } from './request.ts';

type Repositories = {
  readonly budgets?: BudgetRepository;
  readonly categories?: CategoryRepository;
  readonly scenarios?: ScenarioRepository;
};

function calendar(timezone: string) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    calendar: 'gregory',
    numberingSystem: 'latn',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return (time: number) => {
    const parts = Object.fromEntries(
      formatter.formatToParts(time).map(({ type, value }) => [type, value]),
    );
    return `${parts.year?.padStart(4, '0')}-${parts.month}-${parts.day}`;
  };
}

function effectiveInstant(date: string, localDate: ReturnType<typeof calendar>) {
  const midpoint = Date.parse(`${date}T00:00:00.000Z`);
  const day = 86400000;
  let low = midpoint - day;
  let high = midpoint + day;
  while (low < high) {
    const cursor = Math.floor((low + high) / 2);
    if (localDate(cursor) < date) low = cursor + 1;
    else high = cursor;
  }
  if (localDate(low) !== date)
    throw new RangeError('Effective day does not occur in the workspace timezone');
  return new Date(low).toISOString();
}

function orderByKind<T extends { kind: string }>(items: readonly T[]) {
  return [...items].sort(({ kind: left }, { kind: right }) =>
    left < right ? -1 : left === right ? 0 : 1,
  );
}

export function registerRetirementRoutes(app: Hono<ApiEnvironment>, repositories: Repositories) {
  const route = `${API_PREFIX}/private/retirement-transitions`;
  const { budgets, categories, scenarios } = repositories;

  async function expenseCategories(workspaceId: string) {
    if (!categories) throw new ApiFailure('SERVICE_UNAVAILABLE');
    return (await categories.list(workspaceId, false)).filter(
      ({ flowType, archivedAt }) => flowType === 'expense' && archivedAt === null,
    );
  }

  async function readCalendar(workspaceId: string) {
    if (!scenarios) throw new ApiFailure('SERVICE_UNAVAILABLE');
    const settings = await scenarios.settings(workspaceId);
    if (!settings) throw new ApiFailure('NOT_FOUND');
    const localDate = calendar(settings.timezone);
    return { settings, localDate, today: localDate(Date.now()) };
  }

  async function prepare(workspaceId: string, input: RetirementPreviewRequest) {
    if (!budgets) throw new ApiFailure('SERVICE_UNAVAILABLE');
    const { settings, localDate, today } = await readCalendar(workspaceId);
    const { effectiveDate, drawdownDate } = input;
    if (effectiveDate <= today || !effectiveDate.endsWith('-01') || drawdownDate <= effectiveDate) {
      throw new ApiFailure('UNPROCESSABLE_ENTITY');
    }
    if (settings.currency !== 'CAD' && settings.currency !== 'CNY' && settings.currency !== 'JPY') {
      throw new ApiFailure('UNPROCESSABLE_ENTITY');
    }
    const currency: CurrencyCode = settings.currency;
    const assumptions = {
      ...input,
      expenses: orderByKind(input.expenses),
      incomes: orderByKind(input.incomes),
    };
    const next = new Date(`${effectiveDate}T00:00:00.000Z`);
    next.setUTCMonth(next.getUTCMonth() + 1);
    const periodEnd = next.toISOString().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(periodEnd)) throw new ApiFailure('UNPROCESSABLE_ENTITY');
    const [existing, eligible] = await Promise.all([
      budgets.list(workspaceId),
      expenseCategories(workspaceId),
    ]);
    const allowed = new Set(eligible.map(({ id }) => id));
    const active = existing.find(
      (item) =>
        item.state === 'active' &&
        item.periodType === 'monthly' &&
        item.periodStart === effectiveDate &&
        item.currency === currency,
    );
    if (
      assumptions.expenses.some(({ categoryId }) => !allowed.has(categoryId)) ||
      active?.lines.some(({ categoryId }) => !allowed.has(categoryId))
    ) {
      throw new ApiFailure('UNPROCESSABLE_ENTITY');
    }
    try {
      const amount = (minor: string) => fromJsonMoney({ currency, amountMinor: minor }).amountMinor;
      const lines = retirementBudgetLines(
        currency,
        active?.lines ?? [],
        assumptions.expenses.map(({ categoryId, amountMinor }) => ({
          categoryId,
          amountMinor: amount(amountMinor),
        })),
      );
      const projectedIncomeMinor = assumptions.incomes
        .reduce((total, { amountMinor }) => total + amount(amountMinor), 0n)
        .toString();
      const effectiveAt = effectiveInstant(effectiveDate, localDate);
      const guard = {
        baseBudgetId: active?.id ?? null,
        baseBudgetRevision: active?.revision ?? null,
      };
      const body = {
        assumptions,
        effectiveDate,
        effectiveAt,
        drawdownDate,
        currency,
        periodEnd,
        projectedIncomeMinor,
        lines: lines.map(({ categoryId, planned }) => ({
          categoryId,
          plannedMinor: planned.amountMinor.toString(),
        })),
      };
      const previewHash = await hashInputs({ workspaceId, guard, ...body });
      const snapshot = RetirementPreviewResponseSchema.parse({
        ...body,
        previewHash,
        stage: retirementStageAt(today, effectiveDate, drawdownDate),
      });
      return {
        snapshot,
        guard,
        draft: {
          periodType: 'monthly' as const,
          periodStart: effectiveDate,
          periodEnd,
          currency,
          lines,
        } satisfies BudgetDraft,
      };
    } catch (error) {
      if (error instanceof RangeError || error instanceof TypeError)
        throw new ApiFailure('UNPROCESSABLE_ENTITY');
      throw error;
    }
  }

  app.get(`${route}/options`, async (context) => {
    const { workspaceId } = getAuthContext(context);
    const { settings } = await readCalendar(workspaceId);
    return context.json(
      RetirementOptionsSchema.parse({
        currency: settings.currency,
        categories: await expenseCategories(workspaceId),
      }),
    );
  });

  app.get(route, async (context) => {
    const { workspaceId } = getAuthContext(context);
    if (!budgets) throw new ApiFailure('SERVICE_UNAVAILABLE');
    const { today } = await readCalendar(workspaceId);
    const rows = await budgets.listRetirementTransitions(workspaceId);
    return context.json(
      RetirementHistorySchema.parse(
        rows.map(({ budgetId, snapshotJson }) => {
          const snapshot = RetirementPreviewResponseSchema.parse(JSON.parse(snapshotJson));
          return {
            budgetId,
            snapshot: {
              ...snapshot,
              stage: retirementStageAt(today, snapshot.effectiveDate, snapshot.drawdownDate),
            },
          };
        }),
      ),
    );
  });

  app.post(`${route}/preview`, async (context) => {
    const { workspaceId } = getAuthContext(context);
    const body = RetirementPreviewRequestSchema.safeParse(await readJson(context.req.raw));
    if (!body.success) throw new ApiFailure('INVALID_REQUEST');
    const { snapshot } = await prepare(workspaceId, body.data);
    return context.json(snapshot);
  });

  app.post(`${route}/confirm`, async (context) => {
    const { workspaceId, actorId } = getAuthContext(context);
    if (!budgets) throw new ApiFailure('SERVICE_UNAVAILABLE');
    const data = RetirementConfirmRequestSchema.safeParse(await readJson(context.req.raw));
    if (!data.success) throw new ApiFailure('INVALID_REQUEST');
    const { request, previewHash } = data.data;
    const budgetId = `retirement-${await hashInputs({
      previewHash,
      request: {
        ...request,
        expenses: orderByKind(request.expenses),
        incomes: orderByKind(request.incomes),
      },
    })}`;
    const exists = async () =>
      (await budgets.listRetirementTransitions(workspaceId)).some(
        (row) => row.budgetId === budgetId,
      );
    if (await exists()) return context.json(RetirementConfirmationSchema.parse({ budgetId }));
    const { snapshot, guard, draft } = await prepare(workspaceId, request);
    if (snapshot.previewHash !== previewHash) throw new ApiFailure('CONFLICT');
    try {
      await budgets.createDraft(workspaceId, actorId, budgetId, draft, guard, {
        effectiveAt: snapshot.effectiveAt,
        snapshotJson: canonicalJson(snapshot),
      });
    } catch (error) {
      if (!(await exists())) {
        if (
          hasDatabaseMessage(error, 'NOT NULL constraint failed: budget_versions.id') ||
          hasDatabaseMessage(error, 'budget lines require a draft and an active expense category')
        ) {
          throw new ApiFailure('CONFLICT');
        }
        if (hasDatabaseMessage(error, 'invalid budget actor'))
          throw new ApiFailure('UNPROCESSABLE_ENTITY');
        throw error;
      }
    }
    return context.json(RetirementConfirmationSchema.parse({ budgetId }));
  });
}
