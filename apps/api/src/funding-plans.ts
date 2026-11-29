import {
  AcceptedFundingPlanSchema,
  API_PREFIX,
  FundingPlanConfirmRequestSchema,
  FundingPlanHistorySchema,
  FundingPlanPreviewRequestSchema,
  FundingPlanPreviewResponseSchema,
  type FundingPlanPreviewRequest,
} from '@finpath/contracts';
import {
  type FundingCandidate,
  type PriorityRating,
  forecastSafeCash,
  fromJsonMoney,
  proposeFundingPlan,
  rankPriorityCandidates,
} from '@finpath/core';
import type {
  AcceptedFundingPlan,
  FundingPlanRepository,
  ReservationRepository,
} from '@finpath/persistence/repository';
import type { Hono } from 'hono';
import { getAuthContext } from './auth.ts';
import { ApiFailure, type ApiEnvironment } from './errors.ts';
import { hasDatabaseMessage, readJson } from './request.ts';

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value)
      .filter(([, entry]) => entry !== undefined)
      .sort(([left], [right]) => (left === right ? 0 : left < right ? -1 : 1))
      .map(([key, entry]) => `${JSON.stringify(key)}:${canonicalJson(entry)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

async function hashSnapshot(snapshot: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(snapshot));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function hashInputs(input: unknown) {
  return hashSnapshot(canonicalJson(input));
}

function acceptedResponse(plan: AcceptedFundingPlan) {
  return AcceptedFundingPlanSchema.parse({
    id: plan.id,
    revision: plan.revision,
    acceptedAt: plan.acceptedAt,
    acceptedBy: plan.acceptedBy,
    proposal: JSON.parse(plan.proposalJson),
  });
}

function fundingMonths(asOf: string, deadline: string | null) {
  if (deadline === null) return null;
  if (deadline <= asOf) return 0;
  const yearDifference = Number(deadline.slice(0, 4)) - Number(asOf.slice(0, 4));
  return yearDifference * 12 + Number(deadline.slice(5, 7)) - Number(asOf.slice(5, 7)) + 1;
}

const algorithm = { algorithmId: 'GOAL_ALLOC_RULES', version: '1.0.0' } as const;

export function registerFundingPlanRoutes(
  app: Hono<ApiEnvironment>,
  reservations?: ReservationRepository,
  plans?: FundingPlanRepository,
) {
  const route = `${API_PREFIX}/private/funding-plans`;
  app.post(`${route}/preview`, async (context) => {
    const { workspaceId } = getAuthContext(context);
    if (!reservations) throw new ApiFailure('SERVICE_UNAVAILABLE');
    const body = FundingPlanPreviewRequestSchema.safeParse(await readJson(context.req.raw));
    if (!body.success) throw new ApiFailure('INVALID_REQUEST');
    try {
      const { response } = await preview(workspaceId, body.data, reservations);
      const expectedVersion =
        body.data.includeConfirmation && plans && response.status === 'ready'
          ? await plans.currentRevision(workspaceId)
          : null;
      const confirmation =
        expectedVersion === null
          ? {}
          : {
              confirmation: {
                planId: await hashInputs([response.inputsHash, expectedVersion]),
                expectedVersion,
              },
            };
      return context.json(FundingPlanPreviewResponseSchema.parse({ ...response, ...confirmation }));
    } catch (error) {
      if (error instanceof RangeError) throw new ApiFailure('UNPROCESSABLE_ENTITY');
      throw error;
    }
  });
  app.get(route, async (context) => {
    const { workspaceId } = getAuthContext(context);
    if (!plans) throw new ApiFailure('SERVICE_UNAVAILABLE');
    return context.json(
      FundingPlanHistorySchema.parse((await plans.list(workspaceId)).map(acceptedResponse)),
    );
  });

  app.post(`${route}/:id/confirm`, async (context) => {
    const { workspaceId, actorId } = getAuthContext(context);
    if (!plans || !reservations) throw new ApiFailure('SERVICE_UNAVAILABLE');
    const body = FundingPlanConfirmRequestSchema.safeParse(await readJson(context.req.raw));
    if (!body.success) throw new ApiFailure('INVALID_REQUEST');
    const { expectedVersion, inputsHash, previewRequest } = body.data;
    const id = context.req.param('id');
    if ((await hashInputs([inputsHash, expectedVersion])) !== id) throw new ApiFailure('CONFLICT');
    const revision = expectedVersion + 1;
    const replay = async () => {
      const accepted = await plans.read(workspaceId, id);
      return accepted?.inputsHash === inputsHash && accepted.revision === revision
        ? accepted
        : undefined;
    };
    const prior = await replay();
    if (prior) return context.json(acceptedResponse(prior));
    if ((await plans.currentRevision(workspaceId)) !== expectedVersion)
      throw new ApiFailure('CONFLICT');
    try {
      const computed = await preview(workspaceId, previewRequest, reservations);
      if (
        computed.response.status !== 'ready' ||
        computed.response.inputsHash !== inputsHash ||
        !computed.audit
      ) {
        throw new ApiFailure('CONFLICT');
      }
      const record = await plans.accept({
        id,
        workspaceId,
        revision,
        algorithmId: algorithm.algorithmId,
        algorithmVersion: algorithm.version,
        inputsHash,
        acceptedAt: new Date().toISOString(),
        acceptedBy: actorId,
        proposalJson: JSON.stringify(computed.response),
        ...computed.audit,
      });
      return context.json(acceptedResponse(record));
    } catch (error) {
      const repeated = await replay();
      if (repeated) return context.json(acceptedResponse(repeated));
      if (hasDatabaseMessage(error, 'active owner or editor'))
        throw new ApiFailure('UNPROCESSABLE_ENTITY');
      if (
        error instanceof RangeError ||
        hasDatabaseMessage(error, 'funding proposal stale or already accepted') ||
        hasDatabaseMessage(error, 'UNIQUE constraint failed') ||
        hasDatabaseMessage(error, 'FOREIGN KEY constraint failed')
      )
        throw new ApiFailure('CONFLICT');
      throw error;
    }
  });
}

async function preview(
  workspaceId: string,
  request: FundingPlanPreviewRequest,
  reservations: ReservationRepository,
) {
  const { overrides, includeConfirmation: _includeConfirmation, ...proposalRequest } = request;
  const cashFlow = overrides?.cashFlow;
  const requestedIds = [...request.goalIds].sort();
  const {
    goals: allGoals,
    availableByAccount,
    reservedByGoal,
    token,
  } = await reservations.fundingPlanSnapshot(workspaceId, cashFlow?.currency);
  const requested = requestedIds.map((id) => allGoals.find((goal) => goal.id === id));
  if (requested.some((goal) => goal === undefined)) throw new ApiFailure('NOT_FOUND');
  for (const id of [
    ...Object.keys(overrides?.goalPolicies ?? {}),
    ...(overrides?.remainderGoalId ? [overrides.remainderGoalId] : []),
  ]) {
    if (!requestedIds.includes(id)) throw new ApiFailure('INVALID_REQUEST');
  }
  const goalInputs = requested.filter((goal) => goal !== undefined);
  const activeIds = allGoals
    .filter(({ state }) => state === 'active')
    .map(({ id }) => id)
    .sort();
  const base = { ...algorithm, assumptions: overrides };
  const trace = {
    algorithm,
    workspaceId,
    request: {
      ...proposalRequest,
      ...(overrides === undefined ? {} : { overrides }),
      goalIds: requestedIds,
    },
    activeIds,
    goals: goalInputs.map(({ targetMinor, ...goal }) => ({
      ...goal,
      targetMinor: targetMinor.toString(),
      reservedMinor: (reservedByGoal.get(goal.id) ?? 0n).toString(),
    })),
  };
  const insufficient = (warnings: string[], inputsHash: string) => ({
    response: { ...base, status: 'insufficientData' as const, lines: [], warnings, inputsHash },
    audit: undefined,
  });
  if (!cashFlow) return insufficient(['FORECAST_INPUTS_REQUIRED'], await hashInputs(trace));
  if (
    cashFlow.months.length !== request.forecastHorizon ||
    cashFlow.months[0]?.month !== cashFlow.asOf.slice(0, 7)
  ) {
    throw new ApiFailure('INVALID_REQUEST');
  }
  const money = (amountMinor: string) => {
    try {
      return fromJsonMoney({ currency: cashFlow.currency, amountMinor });
    } catch {
      throw new RangeError('Scenario amount is outside the supported money range');
    }
  };
  const optionalMoney = (amount: string | null) => (amount === null ? null : money(amount));
  const candidates = goalInputs.filter(
    ({ state }) => state === 'active' || state === 'queued' || state === 'paused',
  );
  const inputSnapshot = canonicalJson({
    ...trace,
    availableByAccount: [...availableByAccount.keys()]
      .sort()
      .map((id) => [id, availableByAccount.get(id)?.toString()]),
  });
  const inputsHash = await hashSnapshot(inputSnapshot);
  if (
    availableByAccount.size === 0 ||
    candidates.some(({ currency }) => currency !== cashFlow.currency)
  ) {
    return insufficient(['ELIGIBLE_ACCOUNT_OR_CURRENCY_REQUIRED'], inputsHash);
  }
  const inputWarnings = new Set<string>();
  const forecast = forecastSafeCash({
    ...cashFlow,
    openingLiquid: {
      currency: cashFlow.currency,
      amountMinor: [...availableByAccount.values()].reduce((sum, available) => sum + available, 0n),
    },
    essentialMonthlyOutflow: optionalMoney(cashFlow.essentialMonthlyOutflow),
    warningBuffer: money(cashFlow.warningBuffer),
    months: cashFlow.months.map(({ month, netReceipts, essentials, mandatoryDebt }) => ({
      month,
      netReceipts: optionalMoney(netReceipts),
      essentials: optionalMoney(essentials),
      mandatoryDebt: optionalMoney(mandatoryDebt),
    })),
    committedOutlays: cashFlow.committedOutlays.map(({ endDate, amount, ...outlay }) => ({
      ...outlay,
      ...(endDate === undefined ? {} : { endDate }),
      amount: optionalMoney(amount),
    })),
  });
  const capacities = [];
  for (const row of forecast) {
    for (const warning of row.warnings) inputWarnings.add(warning);
    if (row.safeCapacityMinor !== null)
      capacities.push({ month: row.month, capacityMinor: row.safeCapacityMinor });
  }
  if (capacities.length !== forecast.length) return insufficient([...inputWarnings], inputsHash);
  const referenceCapacity = capacities.reduce<bigint | null>(
    (minimum, { capacityMinor }) =>
      minimum === null || capacityMinor < minimum ? capacityMinor : minimum,
    null,
  );
  const allocation = new Map<string, FundingCandidate>();
  const rankInputs = [];
  for (const goal of candidates) {
    const { createdAt } = goal;
    const reservedMinor = reservedByGoal.get(goal.id) ?? 0n;
    const gapMinor = goal.targetMinor - reservedMinor;
    if (gapMinor <= 0n) continue;
    const policy = overrides?.goalPolicies?.[goal.id];
    const protectedMinor = money(policy?.protectedMinor ?? '0').amountMinor;
    const remainingMonths = fundingMonths(cashFlow.asOf, goal.deadline);
    const preferred = goal.id === overrides?.remainderGoalId;
    allocation.set(goal.id, {
      id: goal.id,
      gapMinor,
      active: goal.state === 'active',
      protectedMinor,
      remainingMonths,
    });
    if (remainingMonths === 0) {
      inputWarnings.add('DEADLINE_SHORTFALL');
      continue;
    }
    if (goal.deadline === null) {
      if (!preferred && protectedMinor === 0n) inputWarnings.add('GOAL_DEADLINE_UNKNOWN');
      continue;
    }
    if (
      !createdAt ||
      policy?.importance === undefined ||
      policy.delayCost === undefined ||
      referenceCapacity === null
    ) {
      return insufficient(['GOAL_PRIORITY_INPUTS_REQUIRED'], inputsHash);
    }
    rankInputs.push({
      id: goal.id,
      createdAt,
      deadline: goal.deadline,
      target: { amountMinor: goal.targetMinor, currency: goal.currency },
      reserved: { currency: cashFlow.currency, amountMinor: reservedMinor },
      monthlyCapacity: { currency: cashFlow.currency, amountMinor: referenceCapacity },
      remainingMonths,
      importance: policy.importance as PriorityRating,
      delayCost: policy.delayCost as PriorityRating,
    });
  }
  const { ranked } = rankPriorityCandidates(rankInputs, cashFlow.asOf);
  const ordered = ranked.flatMap(({ id }) => {
    const goal = allocation.get(id);
    allocation.delete(id);
    return goal ? [goal] : [];
  });
  for (const goal of allocation.values()) {
    if (
      goal.protectedMinor > 0n ||
      goal.id === overrides?.remainderGoalId ||
      goal.remainingMonths === 0
    )
      ordered.push(goal);
  }
  const result = proposeFundingPlan(
    capacities,
    ordered,
    activeIds.length,
    overrides?.remainderGoalId,
  );
  return {
    response: {
      ...base,
      ...result,
      inputsHash,
      warnings: [...new Set([...inputWarnings, ...result.warnings])],
    },
    audit: { currency: cashFlow.currency, inputSnapshot, snapshotToken: token },
  };
}
